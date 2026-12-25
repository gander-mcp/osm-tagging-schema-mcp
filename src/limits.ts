import { AsyncLocalStorage } from "node:async_hooks";
import type { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { BlockList, isIP, isIPv6, type Socket } from "node:net";
import type { Config } from "./config.ts";

/** Address of the client whose HTTP request is being served. */
export const clientAddress = new AsyncLocalStorage<string | undefined>();

/** An IPv6 client owns its whole /64, so that is the unit to limit, not one address. */
function subnet(zoned: string): string {
  // A zone id names the local interface, not the client, and may hold a dot.
  const [address = ""] = zoned.split("%");
  if (!isIPv6(address) || address.includes(".")) return address;
  const [head = "", tail = ""] = address.split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const gap = address.includes("::") ? 8 - front.length - back.length : 0;
  const groups = [...front, ...Array(gap).fill("0"), ...back];
  return `${groups
    .slice(0, 4)
    .map((g) => g.toLowerCase().replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/**
 * The client address: the connection's, or with `trustProxy` proxies in front the entry that
 * many places from the right of `X-Forwarded-For`. Each proxy appends the address it saw, so
 * that entry was added by the first trusted proxy; entries left of it come from the client
 * and can be forged. Brackets and a port are dropped; a shorter header, or an entry that is
 * no IP address, falls back to the connection address.
 */
export function resolveClient(
  connection: string | undefined,
  forwardedFor: string | undefined,
  trustProxy: number,
): string | undefined {
  const entries = trustProxy > 0 ? (forwardedFor?.split(",") ?? []) : [];
  const forwarded = entries[entries.length - trustProxy]
    ?.trim()
    // `[v6]`, `[v6]:port` and `v4:port`; a bare IPv6 address has more than one colon.
    .replace(/^\[(.*)\](?::\d+)?$|^([^:]*):\d+$/, "$1$2");
  const address = forwarded && isIP(forwarded) ? forwarded : connection;
  return address && subnet(address);
}

const MAX_CONNECTIONS_PER_CLIENT = 32;

/** The health check and a proxy on the same host connect from here. */
const loopback = new BlockList();
loopback.addSubnet("127.0.0.0", 8);
loopback.addAddress("::1", "ipv6");

/**
 * Without a trusted proxy each connection address is a client: close its connections over
 * the cap. Behind a proxy they all have the proxy's address, so there is no cap.
 */
export function capConnections(server: EventEmitter, trustProxy: number): void {
  if (trustProxy > 0) return;
  const open = new Map<string, number>();
  server.on("connection", (socket: Socket) => {
    const address = socket.remoteAddress;
    // No address: the peer is gone already.
    if (!address) return;
    if (loopback.check(address, isIPv6(address) ? "ipv6" : "ipv4")) return;
    const key = subnet(address);
    const count = open.get(key) ?? 0;
    if (count >= MAX_CONNECTIONS_PER_CLIENT) {
      socket.destroy();
      return;
    }
    open.set(key, count + 1);
    socket.once("close", () => {
      const left = (open.get(key) ?? 1) - 1;
      if (left) open.set(key, left);
      else open.delete(key);
    });
  });
}

/**
 * Close a connection whose response has not ended within the deadline, or that pipelines:
 * queued replies would pile up in memory while the client reads none of them.
 */
export function guardResponses(server: EventEmitter, deadlineMs: number): void {
  const busy = new WeakSet<Socket>();
  const guard = (req: IncomingMessage, res: ServerResponse): boolean => {
    const { socket } = req;
    if (busy.has(socket)) {
      socket.destroy();
      return false;
    }
    busy.add(socket);
    // The socket, not the response: a queued response has none yet.
    const arm = () => setTimeout(() => socket.destroy(), deadlineMs);
    let deadline = arm();
    // Again once the request is in: a slow upload must not eat into the response time.
    const rearm = () => {
      clearTimeout(deadline);
      deadline = arm();
    };
    req.once("end", rearm);
    res.once("close", () => {
      req.off("end", rearm);
      clearTimeout(deadline);
      busy.delete(socket);
    });
    return true;
  };
  // Before the app's listener, which may answer at once.
  server.prependListener("request", guard);
  // Node answers an unknown Expect itself, without a "request" event; send the same 417.
  server.on("checkExpectation", (req, res) => {
    if (guard(req, res)) res.writeHead(417).end();
  });
}

/** A call refused by a limit; the message is meant for the caller. */
export class LimitedError extends Error {}

/**
 * Limits for HTTP tool calls: slots across all clients (with a bounded wait queue),
 * and per client address a cap on calls in progress, a cap on running calls that leaves
 * one slot to others, and a minimum interval.
 * State lives in this process only.
 */
export class Limiter {
  #active = 0;
  /** Waiting calls in turn order: every client's first, then every second, and so on. */
  #queue: Array<{ key: string; turn: () => void; evict: () => void }> = [];
  /** Slots taken, per client. */
  #running = new Map<string, number>();
  #last = new Map<string, number>();
  /** Calls running or waiting, per client. */
  #held = new Map<string, number>();
  #limits: Config["limits"];

  constructor(limits: Config["limits"]) {
    this.#limits = limits;
  }

  /** Resolves with a release function; throws {@link LimitedError} when refused. */
  async acquire(
    client: string | undefined,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<() => void> {
    const { ipIntervalMs, maxPerClient } = this.#limits;
    // Calls without an address share one key, so that none of them is exempt.
    const key = client ?? "unknown";
    const held = this.#held.get(key) ?? 0;
    if (maxPerClient > 0 && held >= maxPerClient) {
      throw new LimitedError(
        "Too many calls from your address in progress; wait for one to finish.",
      );
    }
    // Monotonic: a wall clock set back would break the time order of the entries.
    const now = performance.now();
    if (ipIntervalMs > 0) {
      // Expired entries go first, so the map holds only clients seen within the interval.
      // Entries are in insertion order, which is time order: stop at the first live one.
      for (const [address, at] of this.#last) {
        if (now - at < ipIntervalMs) break;
        this.#last.delete(address);
      }
      const at = this.#last.get(key);
      if (at !== undefined) {
        const seconds = Math.ceil((at + ipIntervalMs - now) / 1000);
        throw new LimitedError(
          `Too many requests from your address; retry in ${seconds} s.`,
        );
      }
      this.#last.set(key, now);
    }
    this.#held.set(key, held + 1);
    let gone = false;
    // Once only: an eviction counts the call out before its rejection is handled.
    const leave = () => {
      if (gone) return;
      gone = true;
      const left = (this.#held.get(key) ?? 1) - 1;
      if (left) this.#held.set(key, left);
      else this.#held.delete(key);
    };
    try {
      const release = await this.#slot(key, leave, timeoutMs, signal);
      let done = false;
      return () => {
        if (done) return;
        done = true;
        leave();
        release();
      };
    } catch (err) {
      leave();
      // A refused call was not accepted, so it must not hold back the next one.
      // A newer call of this address may own the entry by now; leave that one.
      if (this.#last.get(key) === now) this.#last.delete(key);
      throw err;
    }
  }

  /** One slot less than there are, so that one client cannot take them all. */
  #mayRun(key: string): boolean {
    const cap = Math.max(1, this.#limits.maxConcurrent - 1);
    return (this.#running.get(key) ?? 0) < cap;
  }

  #take(key: string): void {
    this.#running.set(key, (this.#running.get(key) ?? 0) + 1);
  }

  /** Where a new call of `key` goes: before the first waiter of a later turn. */
  #place(key: string): number {
    const turn = this.#queue.filter((w) => w.key === key).length;
    const seen = new Map<string, number>();
    const at = this.#queue.findIndex((w) => {
      const its = seen.get(w.key) ?? 0;
      seen.set(w.key, its + 1);
      return its > turn;
    });
    return at < 0 ? this.#queue.length : at;
  }

  /**
   * Refuses the latest waiting call of the client holding the most, if that is more than
   * `key` holds with its new call. Returns whether a place was freed.
   */
  #makeRoom(key: string): boolean {
    let most = this.#held.get(key) ?? 0;
    let victim: (() => void) | undefined;
    for (const waiter of this.#queue) {
      const held = this.#held.get(waiter.key) ?? 0;
      if (held > most || (victim && held === most)) {
        most = held;
        victim = waiter.evict;
      }
    }
    victim?.();
    return victim !== undefined;
  }

  #slot(
    key: string,
    leave: () => void,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<() => void> {
    const { maxConcurrent, maxQueue } = this.#limits;
    if (maxConcurrent === 0) return Promise.resolve(() => {});
    if (this.#active < maxConcurrent && this.#mayRun(key)) {
      this.#active++;
      this.#take(key);
      return Promise.resolve(this.#releaser(key));
    }
    const busy = "The server is busy; retry in a few seconds.";
    // A cancelled call must not push another one out.
    if (
      this.#queue.length >= maxQueue &&
      (signal?.aborted || !this.#makeRoom(key))
    ) {
      return Promise.reject(new LimitedError(busy));
    }
    return new Promise((resolve, reject) => {
      const stop = (err: LimitedError) => {
        cleanup();
        this.#queue.splice(this.#queue.indexOf(waiter), 1);
        reject(err);
      };
      const onAbort = () =>
        stop(new LimitedError("The caller cancelled the request."));
      const timer = setTimeout(
        () =>
          stop(
            new LimitedError(
              "Timed out waiting for a free slot; the server is busy.",
            ),
          ),
        timeoutMs,
      );
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      };
      // The releasing call hands its slot over, so `#active` stays as it is.
      const turn = () => {
        cleanup();
        resolve(this.#releaser(key));
      };
      const evict = () => {
        leave();
        stop(new LimitedError(busy));
      };
      const waiter = { key, turn, evict };
      this.#queue.splice(this.#place(key), 0, waiter);
      if (signal?.aborted) onAbort();
      else signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  /** Call once per slot; `acquire` sees to that. */
  #releaser(key: string): () => void {
    return () => {
      const left = (this.#running.get(key) ?? 1) - 1;
      if (left) this.#running.set(key, left);
      else this.#running.delete(key);
      const i = this.#queue.findIndex((w) => this.#mayRun(w.key));
      const [next] = i < 0 ? [] : this.#queue.splice(i, 1);
      if (!next) {
        this.#active--;
        return;
      }
      this.#take(next.key);
      next.turn();
    };
  }
}

import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { expect } from "expect";
import {
  capConnections,
  guardResponses,
  LimitedError,
  Limiter,
  resolveClient,
} from "../../src/limits.ts";

const limits = (over: Partial<ConstructorParameters<typeof Limiter>[0]>) => ({
  maxConcurrent: 0,
  maxQueue: 0,
  maxPerClient: 0,
  ipIntervalMs: 0,
  trustProxy: 0,
  ...over,
});

describe("Limiter slots", () => {
  it("lets everything through when off", async () => {
    const l = new Limiter(limits({}));
    await Promise.all([1, 2, 3].map(() => l.acquire("a", 1000)));
  });

  it("queues in arrival order and hands a slot over on release", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1, maxQueue: 2 }));
    const order: number[] = [];
    const first = await l.acquire("a", 1000);
    const second = l.acquire("b", 1000).then((r) => {
      order.push(2);
      return r;
    });
    const third = l.acquire("c", 1000).then((r) => {
      order.push(3);
      return r;
    });
    await sleep(5);
    expect(order).toEqual([]);
    first();
    (await second)();
    (await third)();
    expect(order).toEqual([2, 3]);
  });

  it("refuses when the queue is full", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1 }));
    await l.acquire("a", 1000);
    await expect(l.acquire("b", 1000)).rejects.toThrow(LimitedError);
  });

  it("gives up waiting when the budget ends", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1, maxQueue: 1 }));
    await l.acquire("a", 1000);
    await expect(l.acquire("b", 20)).rejects.toThrow(/timed out/i);
  });

  it("leaves the queue when the caller cancels", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1, maxQueue: 1 }));
    const first = await l.acquire("a", 1000);
    const ctl = new AbortController();
    const waiting = l.acquire("b", 1000, ctl.signal);
    ctl.abort();
    await expect(waiting).rejects.toThrow(/cancelled/i);
    // The queue place is free again and the slot still works.
    const next = l.acquire("c", 1000);
    first();
    (await next)();
  });

  it("frees the slot once, even when released twice", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1 }));
    const release = await l.acquire("a", 1000);
    release();
    release();
    await l.acquire("b", 1000);
    await expect(l.acquire("c", 1000)).rejects.toThrow(LimitedError);
  });
});

describe("Limiter interval", () => {
  it("rejects a second call of one address and tells the wait", async () => {
    const l = new Limiter(limits({ ipIntervalMs: 2000 }));
    await l.acquire("a", 1000);
    await expect(l.acquire("a", 1000)).rejects.toThrow(/retry in [12] s/);
  });

  it("does not share the interval between addresses", async () => {
    const l = new Limiter(limits({ ipIntervalMs: 2000 }));
    await l.acquire("a", 1000);
    await l.acquire("b", 1000);
  });

  it("accepts again after the interval, rejected calls not moving it", async () => {
    const l = new Limiter(limits({ ipIntervalMs: 300 }));
    await l.acquire("a", 1000);
    await sleep(100);
    await expect(l.acquire("a", 1000)).rejects.toThrow(LimitedError);
    await sleep(250);
    await l.acquire("a", 1000);
  });

  it("does not count a call refused by the slot limit", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1, ipIntervalMs: 60_000 }));
    const release = await l.acquire("a", 1000);
    await expect(l.acquire("b", 1000)).rejects.toThrow(/busy/i);
    // `b` was not accepted, so it may try again at once, now with a free slot.
    release();
    await l.acquire("b", 1000);
  });

  it("keeps the newer interval when an older queued call is cancelled", async () => {
    const l = new Limiter(
      limits({ maxConcurrent: 1, maxQueue: 2, ipIntervalMs: 300 }),
    );
    await l.acquire("b", 1000);
    const ctl = new AbortController();
    const old = l.acquire("a", 5000, ctl.signal);
    await sleep(350);
    // Queued too, and counted: the interval of the first call has passed.
    l.acquire("a", 50).catch(() => {});
    ctl.abort();
    await expect(old).rejects.toThrow(/cancelled/i);
    await expect(l.acquire("a", 1000)).rejects.toThrow(/too many requests/i);
  });

  it("shares one interval between calls with no known address", async () => {
    const l = new Limiter(limits({ ipIntervalMs: 2000 }));
    await l.acquire(undefined, 1000);
    await expect(l.acquire(undefined, 1000)).rejects.toThrow(LimitedError);
  });
});

describe("Limiter per client", () => {
  const capped = (over = {}) =>
    new Limiter(limits({ maxPerClient: 1, ...over }));

  it("refuses over the cap, serves another address, frees on release", async () => {
    const l = capped();
    const release = await l.acquire("a", 1000);
    await expect(l.acquire("a", 1000)).rejects.toThrow(/in progress/);
    await l.acquire("b", 1000);
    release();
    release();
    await l.acquire("a", 1000);
    await expect(l.acquire("a", 1000)).rejects.toThrow(LimitedError);
  });

  it("counts waiting calls and forgets cancelled, timed out and busy ones", async () => {
    const l = capped({ maxConcurrent: 1, maxQueue: 1, maxPerClient: 1 });
    const release = await l.acquire("x", 1000);
    const ctl = new AbortController();
    const waiting = l.acquire("a", 1000, ctl.signal);
    await expect(l.acquire("a", 1000)).rejects.toThrow(/in progress/);
    // The queue is full for `b`, and it stays unheld.
    await expect(l.acquire("b", 1000)).rejects.toThrow(/busy/);
    await expect(l.acquire("b", 1000)).rejects.toThrow(/busy/);
    ctl.abort();
    await expect(waiting).rejects.toThrow(/cancelled/);
    await expect(l.acquire("a", 10)).rejects.toThrow(/timed out/i);
    release();
    await l.acquire("a", 1000);
  });

  it("shares one cap between calls with no known address", async () => {
    const l = capped();
    await l.acquire(undefined, 1000);
    await expect(l.acquire(undefined, 1000)).rejects.toThrow(LimitedError);
  });
});

describe("Limiter running cap", () => {
  const started = (p: Promise<() => void>) => {
    const call = { done: false, release: p };
    p.then(
      () => {
        call.done = true;
      },
      // The test checks a rejection through `release`.
      () => {},
    );
    return call;
  };

  it("leaves a slot to others and starts its own waiters in turn", async () => {
    const l = new Limiter(limits({ maxConcurrent: 2, maxQueue: 3 }));
    const first = await l.acquire("a", 1000);
    const second = started(l.acquire("a", 1000));
    const third = started(l.acquire("a", 1000));
    const other = await l.acquire("b", 1000);
    other();
    await sleep(5);
    expect([second.done, third.done]).toEqual([false, false]);
    first();
    await sleep(5);
    expect([second.done, third.done]).toEqual([true, false]);
    (await second.release)();
    (await third.release)();
  });

  it("passes a freed slot over a waiter at its cap", async () => {
    const l = new Limiter(limits({ maxConcurrent: 2, maxQueue: 3 }));
    await l.acquire("a", 1000);
    const b = await l.acquire("b", 1000);
    const ctl = new AbortController();
    const a = started(l.acquire("a", 1000, ctl.signal));
    const c = started(l.acquire("c", 1000));
    b();
    await sleep(5);
    expect([a.done, c.done]).toEqual([false, true]);
    (await c.release)();
    await sleep(5);
    // `c` has left, but `a` is still at its cap: the slot stays free.
    expect(a.done).toBe(false);
    await l.acquire("d", 1000);
    ctl.abort();
    await expect(a.release).rejects.toThrow(/cancelled/i);
  });

  it("runs one call of an address with a single slot", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1, maxQueue: 1 }));
    const first = await l.acquire("a", 1000);
    const second = started(l.acquire("a", 1000));
    await sleep(5);
    expect(second.done).toBe(false);
    first();
    (await second.release)();
  });

  it("does not cap with the slot limit off", async () => {
    const l = new Limiter(limits({ maxConcurrent: 0 }));
    await Promise.all([1, 2, 3].map(() => l.acquire("a", 1000)));
  });

  it("forgets a cancelled or timed out waiter", async () => {
    const l = new Limiter(limits({ maxConcurrent: 2, maxQueue: 1 }));
    const first = await l.acquire("a", 1000);
    const ctl = new AbortController();
    const waiting = l.acquire("a", 1000, ctl.signal);
    ctl.abort();
    await expect(waiting).rejects.toThrow(/cancelled/i);
    await expect(l.acquire("a", 10)).rejects.toThrow(/timed out/i);
    first();
    await l.acquire("a", 1000);
  });
});

describe("resolveClient", () => {
  it("uses the connection address by default and ignores the header", () => {
    expect(resolveClient("10.0.0.2", "203.0.113.9", 0)).toBe("10.0.0.2");
  });

  it("uses the last forwarded entry when the proxy is trusted", () => {
    expect(resolveClient("10.0.0.1", "203.0.113.9, 10.0.0.2", 1)).toBe(
      "10.0.0.2",
    );
  });

  it("is not moved by a forged leading entry", () => {
    expect(resolveClient("10.0.0.1", "1.1.1.1, 198.51.100.4", 1)).toBe(
      "198.51.100.4",
    );
  });

  it("counts proxies from the right, as behind Cloudflare and Traefik", () => {
    const edge = "2400:cb00:1056:1000:4e19:5c0b:36e3:5742";
    expect(resolveClient("172.19.0.1", `87.207.78.50, ${edge}`, 2)).toBe(
      "87.207.78.50",
    );
    // The edge address changes per connection; the client does not.
    const other = "2400:cb00:73:1000:e323:f1e7:6fff:688a";
    expect(resolveClient("172.19.0.1", `87.207.78.50, ${other}`, 2)).toBe(
      "87.207.78.50",
    );
  });

  it("is not moved by a forged leading entry with two proxies", () => {
    expect(
      resolveClient("172.19.0.1", "1.1.1.1, 87.207.78.50, 10.9.9.9", 2),
    ).toBe("87.207.78.50");
  });

  it("falls back to the connection address when the header is shorter than the proxy count", () => {
    expect(resolveClient("172.19.0.1", "6.6.6.6", 2)).toBe("172.19.0.1");
  });

  it("falls back to the connection address without a usable header", () => {
    expect(resolveClient("10.0.0.1", undefined, 1)).toBe("10.0.0.1");
    expect(resolveClient("10.0.0.1", " ", 1)).toBe("10.0.0.1");
  });

  it("drops brackets and a port from the forwarded entry", () => {
    const from = (entry: string) => resolveClient("10.0.0.1", entry, 1);
    expect(from("1.2.3.4:5678")).toBe("1.2.3.4");
    expect(from("[2001:db8::1]:443")).toBe("2001:db8:0:0::/64");
    expect(from("[2001:db8::1]")).toBe("2001:db8:0:0::/64");
    expect(from("::ffff:1.2.3.4")).toBe("::ffff:1.2.3.4");
  });

  it("falls back to the connection address for an entry that is no address", () => {
    expect(resolveClient("10.0.0.1", "unknown", 1)).toBe("10.0.0.1");
    expect(resolveClient("10.0.0.1", "example.com:80", 1)).toBe("10.0.0.1");
  });

  it("groups IPv6 addresses of one /64 and keeps IPv4 as is", () => {
    const a = resolveClient("2001:db8:1:2::1", undefined, 0);
    expect(resolveClient("2001:DB8:1:2:ffff::9", undefined, 0)).toBe(a);
    expect(a).toBe("2001:db8:1:2::/64");
    expect(resolveClient("2001:db8:1:3::1", undefined, 0)).not.toBe(a);
    expect(resolveClient("::1", undefined, 0)).toBe("0:0:0:0::/64");
    expect(resolveClient("::ffff:1.2.3.4", undefined, 0)).toBe(
      "::ffff:1.2.3.4",
    );
    expect(resolveClient("1.2.3.4", undefined, 0)).toBe("1.2.3.4");
  });

  it("ignores a zone id, even one with a dot", () => {
    for (const address of ["fe80::1%eth0.100", "fe80::2%eth0.100"]) {
      expect(resolveClient(address, undefined, 0)).toBe("fe80:0:0:0::/64");
    }
  });
});

describe("Limiter queue", () => {
  /** Queues a call and records, under `name`, when it starts or why it fails. */
  const queue = (l: Limiter, log: string[], key: string, name = key) => {
    l.acquire(key, 1000).then(
      (release) => {
        log.push(name);
        release();
      },
      (err) => log.push(`${name}: ${err.message}`),
    );
  };

  it("starts a later client before another client's second waiter", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1, maxQueue: 4 }));
    const log: string[] = [];
    const first = await l.acquire("x", 1000);
    for (const name of ["a1", "a2", "a3"]) queue(l, log, "a", name);
    queue(l, log, "b");
    first();
    await sleep(5);
    expect(log).toEqual(["a1", "b", "a2", "a3"]);
  });

  it("makes room for a client that holds fewer calls", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1, maxQueue: 3 }));
    const log: string[] = [];
    const first = await l.acquire("x", 1000);
    for (const name of ["a1", "a2", "a3"]) queue(l, log, "a", name);
    // All in one tick: the evicted call is counted out at once.
    queue(l, log, "b");
    queue(l, log, "c");
    await sleep(5);
    expect(log).toEqual([
      expect.stringMatching(/^a3: .*busy/),
      expect.stringMatching(/^a2: .*busy/),
    ]);
    // Now all hold one call, and `a` cannot push anyone out.
    await expect(l.acquire("a", 1000)).rejects.toThrow(/busy/);
    first();
    await sleep(5);
    expect(log.slice(2)).toEqual(["a1", "b", "c"]);
  });

  it("refuses when no client holds more than the new one would", async () => {
    const l = new Limiter(limits({ maxConcurrent: 1, maxQueue: 2 }));
    const log: string[] = [];
    const first = await l.acquire("x", 1000);
    queue(l, log, "a");
    queue(l, log, "b");
    await expect(l.acquire("c", 1000)).rejects.toThrow(/busy/);
    first();
    await sleep(5);
    expect(log).toEqual(["a", "b"]);
  });

  it("frees the interval of an evicted call", async () => {
    const l = new Limiter(
      limits({ maxConcurrent: 1, maxQueue: 1, ipIntervalMs: 20 }),
    );
    const first = await l.acquire("a", 1000);
    await sleep(30);
    const waiting = l.acquire("a", 1000);
    const other = l.acquire("b", 1000);
    await expect(waiting).rejects.toThrow(/busy/);
    // Not "too many requests": the refused call left no interval behind.
    await expect(l.acquire("a", 1000)).rejects.toThrow(/busy/);
    first();
    (await other)();
  });
});

describe("capConnections", () => {
  const setup = (trustProxy = 0) => {
    const server = new EventEmitter();
    capConnections(server, trustProxy);
    return (remoteAddress: string) => {
      const socket = Object.assign(new EventEmitter(), {
        remoteAddress,
        destroyed: false,
        destroy() {
          socket.destroyed = true;
          socket.emit("close");
        },
      });
      server.emit("connection", socket);
      return socket;
    };
  };
  const many = <T>(n: number, open: () => T) => Array.from({ length: n }, open);

  it("closes the 33rd connection of one address, not another's", () => {
    const connect = setup();
    const held = many(32, () => connect("203.0.113.9"));
    expect(held.some((s) => s.destroyed)).toBe(false);
    expect(connect("203.0.113.9").destroyed).toBe(true);
    expect(connect("198.51.100.4").destroyed).toBe(false);
    // The refused one freed nothing; a closed one does.
    expect(connect("203.0.113.9").destroyed).toBe(true);
    held[0]?.emit("close");
    expect(connect("203.0.113.9").destroyed).toBe(false);
  });

  it("counts an IPv6 /64 as one client", () => {
    const connect = setup();
    many(32, () => connect("2001:db8::1"));
    expect(connect("2001:db8::2").destroyed).toBe(true);
    expect(connect("2001:db8:0:1::1").destroyed).toBe(false);
  });

  it("exempts loopback and caps nothing behind a trusted proxy", () => {
    const connect = setup();
    for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) {
      expect(many(100, () => connect(address)).at(-1)?.destroyed).toBe(false);
    }
    const proxied = setup(1);
    expect(many(100, () => proxied("10.0.0.2")).at(-1)?.destroyed).toBe(false);
  });
});

describe("guardResponses", () => {
  const setup = () => {
    const server = new EventEmitter();
    guardResponses(server, 60_000);
    const socket = { destroyed: false, destroy: () => {} };
    socket.destroy = () => {
      socket.destroyed = true;
    };
    const request = (req = new EventEmitter()) => {
      const res = new EventEmitter();
      server.emit("request", Object.assign(req, { socket }), res);
      return res;
    };
    return { socket, request };
  };

  it("closes the connection of a response that does not end", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { socket, request } = setup();
    request();
    t.mock.timers.tick(59_999);
    expect(socket.destroyed).toBe(false);
    t.mock.timers.tick(1);
    expect(socket.destroyed).toBe(true);
  });

  it("counts the deadline from the end of the request", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { socket, request } = setup();
    const req = new EventEmitter();
    request(req);
    t.mock.timers.tick(30_000);
    req.emit("end");
    t.mock.timers.tick(59_999);
    expect(socket.destroyed).toBe(false);
    t.mock.timers.tick(1);
    expect(socket.destroyed).toBe(true);
  });

  it("lets a connection be reused after a response", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { socket, request } = setup();
    request().emit("close");
    request().emit("close");
    t.mock.timers.tick(60_000);
    expect(socket.destroyed).toBe(false);
  });

  it("closes a connection that pipelines", () => {
    const { socket, request } = setup();
    request().emit("close");
    const open = request();
    request();
    expect(socket.destroyed).toBe(true);
    open.emit("close");
  });

  it("guards a request with an unknown Expect, which gets a 417", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const server = new EventEmitter();
    guardResponses(server, 60_000);
    let destroyed = false;
    const socket = {
      destroy: () => {
        destroyed = true;
      },
    };
    let status = 0;
    const res = Object.assign(new EventEmitter(), {
      writeHead: (code: number) => {
        status = code;
        return { end: () => {} };
      },
    });
    server.emit(
      "checkExpectation",
      Object.assign(new EventEmitter(), { socket }),
      res,
    );
    expect(status).toBe(417);
    t.mock.timers.tick(60_000);
    expect(destroyed).toBe(true);
  });
});

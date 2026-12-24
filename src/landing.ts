import { html } from "hono/html";
import { promptsMetadata, toolsMetadata } from "./metadata.ts";
import { MAX_RESULT_CHARS } from "./server.ts";

const DOCS = "https://github.com/gander-mcp/osm-tagging-schema-mcp#readme";
const REPO = "https://github.com/gander-mcp/osm-tagging-schema-mcp";

const FAVICON = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
  '<rect width="32" height="32" rx="7" fill="#17181c"/>',
  '<path d="M13 16 6 5M13 16 6 27M13 16h14" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>',
  '<path d="M17 27.500C28 24 29.500 12 21 6" fill="none" stroke="#55ff22" stroke-width="3.400" stroke-linecap="round"/>',
  '<path d="M17.200 3.200 24.500 3.800 20.800 10.200Z" fill="#55ff22"/>',
  '<path d="M13 7.500C14 13 16 15 21.500 16 16 17 14 19 13 24.500 12 19 10 17 4.500 16 10 15 12 13 13 7.500Z" fill="#ffd23f" stroke="#17181c" stroke-width="1.200"/>',
  "</svg>",
].join("");

const COPY_ICON = html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>`;

// Map strip beside each section, stretched to its height. Every route enters and
// leaves at x=60, so the segments join into one line.
const STREETS = [
  "M0 30H120",
  "M0 75L120 105",
  "M0 140H70L120 180",
  "M15 0V200",
  "M45 0L75 100L45 200",
  "M105 0V90L90 140L105 200",
  "M0 190L60 130L120 120",
];

function map(route: string, color: string) {
  const line = (d: string, stroke: string, width: number) =>
    html`<path d="${d}" stroke="${stroke}" stroke-width="${width}" vector-effect="non-scaling-stroke"/>`;
  return html`<svg viewBox="0 0 120 200" preserveAspectRatio="none" aria-hidden="true">
    ${STREETS.map((d) => line(d, "var(--street)", 3))}
    ${line(route, "var(--bg)", 16)}${line(route, color, 10)}
  </svg>`;
}

/** The `GET /` page of the HTTP transport. `mcpUrl` comes from the request, so it is escaped. */
export function landingPage(mcpUrl: string) {
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OSM Tagging Schema MCP</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(FAVICON)}">
<style>
  :root { color-scheme: light dark; --ink: #14141c; --bg: #fff; --fg: var(--ink); --street: #d9dbe1; --gutter: 8.5rem; }
  @media (prefers-color-scheme: dark) { :root { --bg: #1d1f24; --fg: #fff; --street: #3c4049; } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 1rem/1.6 system-ui, sans-serif; overflow-wrap: anywhere; }
  main { display: flex; flex-direction: column; max-width: 54rem; min-height: 100vh; margin: 0 auto; padding: 0 1rem; }
  section:last-child { flex: 1; }
  section { position: relative; min-height: 9rem; padding: 0.75rem 0 2rem calc(var(--gutter) + 1.5rem); }
  /* Shifted down by the station centre, so the line changes colour under a station. */
  section > svg { position: absolute; left: 0; top: calc(1rem + 11px); width: var(--gutter); height: 100%; fill: none; stroke-linejoin: round; }
  section:first-child > svg { top: 0; height: calc(100% + 1rem + 11px); }
  section:last-child > svg { height: calc(100% - 1rem - 11px); }
  section::after { z-index: 1; content: ""; position: absolute; left: calc(var(--gutter) / 2 - 11px); top: 1rem; width: 22px; height: 22px; border: 5px solid var(--fg); border-radius: 50%; background: var(--bg); }
  h1 { margin: 0; font-size: 2.5rem; line-height: 1.1; letter-spacing: -0.02em; text-wrap: balance; }
  h2 { margin: 0 0 0.5rem; font-size: 1.5rem; line-height: 1.3; }
  h2 code { font-size: 0.85em; }
  p { margin: 0.75rem 0; text-wrap: pretty; }
  code { font-family: ui-monospace, monospace; font-size: 0.9375rem; }
  pre { margin: 0; white-space: pre-wrap; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .copy { display: flex; align-items: center; gap: 0.75rem; width: 100%; padding: 0.875rem 1rem; background: var(--ink); color: #fff; border: 1px solid #6b6f7a; border-radius: 0.75rem; font: inherit; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
  .copy:hover { border-color: #ffd23f; }
  .copy:active { background: #262633; }
  .copy code { flex: 1; min-width: 0; }
  .copy svg { flex: none; color: #ffd23f; }
  /* The top margin keeps the status label off the heading. */
  .command { position: relative; margin-top: 1rem; }
  /* Out of the flow, so the feedback never moves the page. */
  .status { position: absolute; right: 0.75rem; top: 0; translate: 0 -50%; padding: 0 0.5rem; border-radius: 0.5rem; background: #ffd23f; color: var(--ink); font-size: 0.875rem; font-weight: 700; }
  .status:empty { padding: 0; }
  /* The failure text stays, so it takes its own line instead of covering the command. */
  .status.failed { position: static; display: block; width: fit-content; margin: 0.5rem 0 0 auto; translate: none; }
  .copy svg, nav svg { width: 1.25rem; height: 1.25rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  /* The bare URL: a smaller, outlined field. */
  .url { width: fit-content; max-width: 100%; }
  .url .copy { min-height: 2.75rem; padding: 0.375rem 0.75rem; background: transparent; color: var(--fg); border-color: #6b6f7a; border-radius: 0.5rem; }
  .url .copy:hover { border-color: var(--fg); }
  .url .copy:active { background: var(--street); }
  .url code { font-size: 0.875rem; }
  .url svg { color: inherit; }
  a { color: inherit; text-underline-offset: 0.2em; }
  nav a { display: inline-flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; }
  nav svg.filled { fill: currentColor; stroke: none; }
  a:focus-visible, .copy:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
  .copy:focus-visible { outline-color: var(--fg); }
  ul { list-style: none; margin: 0; padding: 0; }
  li { margin-bottom: 0.5rem; }
  li code { display: block; }
  nav { display: flex; flex-wrap: wrap; gap: 1.5rem; }
  ::selection { background: #ffd23f; color: var(--ink); }
  @media (max-width: 36rem) { :root { --gutter: min(3rem, 12vw); } main { padding: 0 min(1rem, 4vw); } h1 { font-size: min(2.5rem, 12vw); } h2 { font-size: max(1.15rem, min(1.5rem, 8vw)); } section { padding-left: calc(var(--gutter) + min(0.75rem, 3vw)); } .copy { gap: min(0.5rem, 2vw); padding: min(0.75rem, 3.5vw); } .copy code { font-size: 0.8125rem; } li code, pre code { font-size: 0.8125rem; } }
</style>
</head>
<body>
<main>
  <section>
    ${map("M60 0V50L30 80V130L60 160V200", "#d81f72")}
    <h1>OSM Tagging Schema MCP</h1>
    <p>MCP server is running. It answers questions about OpenStreetMap tags and presets and validates tag collections.</p>
  </section>
  <section>
    ${map("M60 0V60L90 90V120L60 150V200", "#d81f72")}
    <h2>Add it to Claude Code</h2>
    <div class="command">
      <button type="button" class="copy" title="Copy">
        <span class="sr">Copy</span>
        <code>claude mcp add --transport http osm-tagging ${mcpUrl}</code>
        ${COPY_ICON}
      </button>
      <span class="status" role="status"></span>
    </div>
    <p>Run it in a terminal. Then type <code>/mcp</code> in Claude Code to check the connection, and ask, for example, “Is amenity=parking_lot a valid tag?”.</p>
    <p>MCP URL for other clients:</p>
    <div class="command url">
      <button type="button" class="copy" title="Copy">
        <span class="sr">Copy</span>
        <code>${mcpUrl}</code>
        ${COPY_ICON}
      </button>
      <span class="status" role="status"></span>
    </div>
    <p><strong>No authentication.</strong> Your requests pass through this server, so do not put private data in them.</p>
  </section>
  <section>
    ${map("M60 0V40L30 70V150L60 180V200", "#006fba")}
    <h2>Tools</h2>
    <ul>${Object.values(toolsMetadata).map(({ name, title }) => html`<li>${title}: <code>${name}</code></li>`)}</ul>
    <p>Results over ${MAX_RESULT_CHARS.toLocaleString("en-US")} characters are refused.</p>
  </section>
  <section>
    ${map("M60 0V50L90 80V140L60 170V200", "#007a49")}
    <h2>Prompts</h2>
    <ul>${Object.values(promptsMetadata).map(({ name, title }) => html`<li>${title}: <code>${name}</code></li>`)}</ul>
  </section>
  <section>
    ${map("M60 0V70L30 100V130L60 160V200", "#c26a00")}
    <nav>
      <a href="${DOCS}" target="_blank" rel="noopener">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>
        Documentation
      </a>
      <a href="${REPO}" target="_blank" rel="noopener">
        <svg class="filled" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>
        GitHub
      </a>
    </nav>
  </section>
</main>
<script>
  for (const button of document.querySelectorAll(".copy")) {
    const text = button.querySelector("code");
    const status = button.nextElementSibling;
    let timer;
    button.addEventListener("click", async () => {
      clearTimeout(timer);
      status.textContent = "";
      status.classList.remove("failed");
      try {
        await navigator.clipboard.writeText(text.textContent);
        status.textContent = "Copied";
        timer = setTimeout(() => (status.textContent = ""), 2000);
      } catch {
        // No clipboard over plain HTTP on a non-loopback name: select it and keep saying so.
        getSelection().selectAllChildren(text);
        status.classList.add("failed");
        status.textContent = matchMedia("(pointer: coarse)").matches ? "Selected: long-press to copy" : "Selected: Ctrl+C / ⌘C";
      }
    });
  }
</script>
</body>
</html>`;
}

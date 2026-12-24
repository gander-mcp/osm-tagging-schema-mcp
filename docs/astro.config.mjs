import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://gander-mcp.github.io",
  base: "/osm-tagging-schema-mcp",
  // Pages get flat `usage.html` addresses, as in osm-overpass-mcp.
  build: { format: "file" },
  integrations: [
    starlight({
      title: "OSM Tagging Schema MCP",
      logo: { src: "./public/favicon.svg" },
      description:
        "Query and validate OpenStreetMap tags from your LLM client.",
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/gander-mcp/osm-tagging-schema-mcp",
        },
      ],
      customCss: ["./src/styles/custom.css"],
      // External links open in a new tab, the header icon included.
      head: [
        {
          tag: "script",
          content: `addEventListener("DOMContentLoaded", () => {
  for (const a of document.querySelectorAll('a[href^="http"]')) {
    if (a.host === location.host) continue;
    a.target = "_blank";
    a.rel = "noopener";
  }
});`,
        },
      ],
      // A command cut off on a phone is hard to check; wrapping adds no newline when copied.
      expressiveCode: { defaultProps: { wrap: true } },
      sidebar: [{ label: "Home", link: "/" }, "usage"],
    }),
  ],
});

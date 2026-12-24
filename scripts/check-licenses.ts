// Fails on a production dependency whose license is not on the allow list.
// Usage: npm sbom --sbom-format cyclonedx --omit dev | node scripts/check-licenses.ts
import { text } from "node:stream/consumers";

const ALLOWED = new Set([
  "MIT",
  "Apache-2.0",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
]);

type License = {
  license?: { id?: string; name?: string };
  expression?: string;
};
type Component = { name: string; version: string; licenses?: License[] };

const { components } = JSON.parse(await text(process.stdin)) as {
  components: Component[];
};

for (const { name, version, licenses = [] } of components) {
  // An expression such as "MIT OR GPL-3.0" is rejected: review it by hand.
  const found = licenses.map(
    (l) => l.license?.id ?? l.expression ?? l.license?.name ?? "unknown",
  );
  if (found.length === 0 || !found.every((id) => ALLOWED.has(id))) {
    console.error(`${name}@${version}: ${found.join(", ") || "no license"}`);
    process.exitCode = 1;
  }
}

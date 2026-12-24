import { createRequire } from "node:module";

// Resolved at runtime: package.json sits one level above both src/ and dist/.
export const { version } = createRequire(import.meta.url)(
  "../package.json",
) as {
  version: string;
};

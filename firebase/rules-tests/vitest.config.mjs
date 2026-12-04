// Runs the mechanics rules-lock tests from firebase/rules-tests (a path that
// does NOT trigger the Cloud Functions deploy workflow). Dependencies are
// installed in firebase/functions, so they are aliased from there.
// Run: cd firebase && npx firebase-tools emulators:exec --only firestore --project demo-driver-saathi "npx --prefix functions vitest run --config rules-tests/vitest.config.mjs"
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const nm = resolve(here, "../functions/node_modules");
export default {
  root: here,
  css: { postcss: { plugins: [] } },
  resolve: { alias: {
    vitest: resolve(nm, "vitest"),
  } },
  test: { include: ["*.test.ts"] },
};

import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { defineConfig } from "eslint/config";

// Node loads this file with its own type stripping (the lint script's unstable_native_nodejs_ts_config flag), so ESLint needs no jiti.
// shortcut: typescript-eslint needs the TypeScript 6 API, so package.json points `typescript` at @typescript/typescript6 and keeps TypeScript 7 as @typescript/native, which owns the `tsc` that `npm run typecheck` runs; drop the alias once typescript-eslint supports TypeScript 7 (typescript-eslint/typescript-eslint#10940).
export default defineConfig([...nextVitals, ...nextTs]);

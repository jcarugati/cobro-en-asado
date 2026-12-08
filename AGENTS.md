# Cobro en Asado — agent instructions

Purpose: Tu sueldo, en la unidad que entendemos todos: kilos de asado. — see docs/DESIGN.md (the agreed design; source of truth for scope).

## Constraints (MUST NOT)
- MUST NOT commit, log, or ship to the browser the INDEC API key. Locally use `with-indec <cmd>`; where the key lives: docs/OPERATIONS.md.
- MUST NOT use paid services, paid plans, or runtime LLM API calls. Free tiers only (Vercel Hobby).
- MUST NOT write code outside TypeScript. All logic/data code uses Effect TS v4 following https://effect.website/docs/v4/code-style/guidelines (runMain-style entry points where applicable; no tacit/point-free calls like `Effect.map(fn)` or `flow`; write `Effect.map((x) => fn(x))`).

## Conventions
- UI copy in Spanish (Argentina); code, comments, docs in English.
- Minimalist, simple UI. One PR per task; every merge to main deploys to production.
- Vercel CLI/API: use `with-vercel <cmd>`. Team, project and hosting identifiers: docs/OPERATIONS.md.

## Enforce mechanically
- Enforce a property with the earliest, cheapest rung that can: code shape (types that make illegal states unrepresentable, clear module boundaries), then static checks, then tests, then runtime checks. Prose rules are the last resort, for what no tool can decide.
- Turn a recurring bug or review finding, or any validated reusable lesson, into the smallest durable prevention: a type, compiler flag, or test that would have caught it, run in CI; else a concrete rule here. `AGENTS.md` is the one canonical source; links or copies must not drift. No incident narration, model versions (except owner model-routing rules), infrastructure details, or secrets.
- Prefer integration and end-to-end tests, plus property-based tests where the input space is wide, over many narrow unit tests.
- Delete dead code, unused exports, and legacy APIs that a change touches or replaces, and note others as follow-ups, so agents cannot copy wrong patterns; do wide refactors with syntax-tree codemods, not find-and-replace.
- Keep checks fast and deterministic, and run them in CI on every pull request (GitHub CI runs `npm run typecheck`, `npm run knip` (unused files, exports and dependencies), `npm run lint` (ESLint with the Next.js config, no warnings allowed), `npm test` and `npm run e2e` (Playwright on the built app, served the committed fixture snapshot, so no key); the Vercel preview check builds every PR; locally, build with `with-indec npm run build`). Every check reported on the final head must pass before merge (skipped or neutral counts as passing); a failing or pending check blocks it, even where the host cannot enforce required checks.
- Use formal methods, deterministic simulation, or record/replay only where the risk justifies the cost.

## Status
Live (production URL: docs/OPERATIONS.md): the pay calculator, price-and-wage race chart, “Horas de laburo” view, “Armá tu asado” planner and “¿Más o menos?” game. Follow-ups: docs/PLAN.md.

# Operations

Tool and hosting identifiers. The rules that use them live in `AGENTS.md`.

## Vercel

- Team: `testingstudios-4007s-projects` (`team_4hAit7X9yHNvtMPrMA0ezMqQ`). Project: `cobro-en-asado`.
- Deploys: the Vercel Git integration, for production and PR previews. Production URL: https://cobro-en-asado.vercel.app.
- CLI and API wrapper: `with-vercel <cmd>` exposes `$VERCEL_TOKEN` to the child.

## INDEC key

- Locally: `with-indec <cmd>` exposes `$INDEC_API_KEY` to the child.
- On Vercel: the env var `INDEC_API_KEY`, sensitive and server-only.

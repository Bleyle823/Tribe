# Cloud Agent notes

## Cursor port preview (5173 / 8787)

Port URLs like `https://p-5173-….agent.cvm.dev/` are **not** Tribe yet. Cursor’s ingress redirects to **`/_ingress/login`** (“Cloud Agent – Enter your access token”).

1. Open this agent on [cursor.com/agents](https://cursor.com/agents) → **Ports** → port **5173** (or **8787**).
2. Copy the **access token** and submit it on the preview login page.
3. Hard-refresh the Tribe tab (Ctrl+Shift+R / Cmd+Shift+R).

**Vite dev (5173):** `npm run dev` in the repo root (web + server). Host must be allowed (see `web/vite.config.ts` `allowedHosts`).

**Single-port preview (8787):** `npm run preview:cloud` — serves the **built** web app and API together (fewer moving parts through the tunnel).

Ensure `.env` has `HOST=0.0.0.0`, `DEV_LOGIN=1`, and your email in `ALLOWED_EMAILS` for dev sign-in on previews.

**OpenRouter chat:** set `OPENROUTER_API_KEY`, `HERMES_DEFAULT_PROVIDER=openrouter`, and `HERMES_DEFAULT_MODEL=upstage/solar-mini-4-5` in `.env`. Run `npm i` so `node_modules/.bin/hermes` exists. Before starting the API, `unset HERMES_BIN` if your shell still exports `HERMES_BIN=hermes` (Node `--env-file` does not override existing env vars). Smoke test: `npm run verify:openrouter`.

**Runway speech:** set `RUNWAYML_API_SECRET` and `TRIBE_VOICE_TTS_PROVIDER=runway`. Live voice calls default to Runway when that key is set (`TRIBE_VOICE_CALL_PROVIDER=runway` | `xai`): Hermes turns + Runway TTS + browser Web Speech API for user speech (no xAI realtime WebSocket). Managed Hermes homes attach `runway_dev` MCP at `RUNWAY_DEV_MCP_URL` (browser OAuth on first use — do not put the API key in MCP config). Smoke test: `npm run verify:runway`.
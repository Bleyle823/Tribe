# Cursor Live App environment

Published Tribe apps **do not ship `.env`**. Values come from **`cursor-app.json`** (non-secrets) and **Apps → Secrets** (API keys).

## Required secrets (Apps dashboard)

Bind these in Cursor before or after publish (the agent declares them with `bind-app-secrets`):

| Name | Purpose |
|------|---------|
| `SESSION_SECRET` | Long random string (`openssl rand -hex 32`) |
| `XAI_API_KEY` | Server startup + `x_search` |
| `COMPOSIO_API_KEY` | Google sign-in + connectors |
| `ORGO_API_KEY` | Remote computer screens (optional for chat-only demo) |
| `OPENROUTER_API_KEY` | Hermes chat |
| `RUNWAYML_API_SECRET` | Voice TTS / calls |
| `HERMES_KEY` | Primary Hermes gateway API key (if not bundled in engine home) |

Optional: `UNISWAP_API_KEY`, `HEDERA_PRIVATE_KEY`, `SEPOLIA_PRIVATE_KEY`, `TRIBE_JUDGE_CODE` (shared code for judge sign-in when Google is unavailable).

## Judge code sign-in

When `TRIBE_JUDGE_CODE` is set as a **secret**, the sign-in page offers **Continue with judge code** (hosted only). The email must still appear in `ALLOWED_EMAILS` unless `TRIBE_OPEN_SIGNIN=1`. Fleet record edits via `POST /api/desk/fleet/:role` are disabled on hosted runtimes.

## Required public config (Apps environment variables)

Set these as **non-secret** env vars on the published app (or extend `cursor-app.json` → `env`):

| Name | Example | Purpose |
|------|---------|---------|
| `APP_URL` | `https://your-slug.apps.grok.bot` | OAuth + CORS (match the live app URL) |
| `SERVER_URL` | same as `APP_URL` | Single-port deploy |
| `ALLOWED_EMAILS` | `you@example.com` | Who may sign in on a **public** URL |
| `OWNER_EMAIL` | `you@example.com` | Primary bot on shared agent |

After publish, copy the live URL into `APP_URL` and `SERVER_URL`, then republish if the first build used localhost.

## Sign-in on the public link

- **Google (Composio)** with `TRIBE_OPEN_SIGNIN=1` allows any verified Google account.
- **Email join** is disabled on Cursor hosted runtimes (no account takeover by email guessing).
- Set `ALLOWED_EMAILS` to restrict Google sign-in instead of open sign-in.

## Limits on hosted runtimes

- SQLite and Hermes engine homes use `/tmp` (ephemeral); data resets on cold starts.
- Orgo screens and multi-gateway Hermes need a full VM (Orgo / `pack.sh`), not a lightweight Live App.
# Cloud Agent notes

## Cursor port preview (5173 / 8787)

Port URLs like `https://p-5173-….agent.cvm.dev/` are **not** Tribe yet. Cursor’s ingress redirects to **`/_ingress/login`** (“Cloud Agent – Enter your access token”).

1. Open this agent on [cursor.com/agents](https://cursor.com/agents) → **Ports** → port **5173** (or **8787**).
2. Copy the **access token** and submit it on the preview login page.
3. Hard-refresh the Tribe tab (Ctrl+Shift+R / Cmd+Shift+R).

**Vite dev (5173):** `npm run dev` in the repo root (web + server). Host must be allowed (see `web/vite.config.ts` `allowedHosts`).

**Single-port preview (8787):** `npm run preview:cloud` — serves the **built** web app and API together (fewer moving parts through the tunnel).

Ensure `.env` has `HOST=0.0.0.0`, `DEV_LOGIN=1`, and your email in `ALLOWED_EMAILS` for dev sign-in on previews.
# Tribe

Tribe is a web app for a team of Hermes agents: chat with each bot, watch its work on a shared Orgo computer, connect apps through Composio, and use xAI for voice and research on X. This codebase began as a rebrand of the Bot HQ open-source project (MIT).

**Requirements:** Node.js 22 or newer.

## Quick start

```bash
cp .env.example .env   # fill in secrets; see comments in the file
npm install
npm run dev
```

The web app is served at `http://localhost:5173` (see `APP_URL` in `.env`). The API listens on `PORT` (default `8787`).

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Security](SECURITY.md)

Production installs on an Orgo computer use `scripts/pack.sh` and `scripts/install-on-computer.sh` on that machine. New installs use paths under `/opt/tribe`; older Bot HQ paths (`/opt/hq`, `/root/bothq`) are not used unless data is already there.

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server + Vite frontend |
| `npm run build` | Production build |
| `npm run typecheck` | TypeScript check |
| `npm run verify:composio` | Smoke-check Composio credentials |
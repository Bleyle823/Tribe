// Verifies COMPOSIO_API_KEY against Composio's API and optionally tests Gmail auth config.
// Usage: node --env-file=.env scripts/verify-composio.mjs

const key = process.env.COMPOSIO_API_KEY?.trim();
if (!key) {
  console.error('COMPOSIO_API_KEY is missing. Copy a project key from https://dashboard.composio.dev → Settings → API Keys');
  process.exit(1);
}

const res = await fetch('https://backend.composio.dev/api/v3.1/toolkits?limit=1', {
  headers: { 'x-api-key': key },
});
if (!res.ok) {
  const body = await res.text();
  console.error(`Invalid COMPOSIO_API_KEY (HTTP ${res.status}). Use a Project API key from the dashboard, not a Connect/MCP token.`);
  console.error(body.slice(0, 300));
  process.exit(1);
}

const gmail = await fetch('https://backend.composio.dev/api/v3.1/toolkits/gmail', {
  headers: { 'x-api-key': key },
});
console.log('COMPOSIO_API_KEY OK');
if (gmail.ok) {
  const t = await gmail.json();
  const managed = (t.composio_managed_auth_schemes ?? []).length > 0;
  console.log(`Gmail toolkit: managed OAuth ${managed ? 'available' : 'check custom auth in dashboard'}`);
} else {
  console.warn('Could not load gmail toolkit metadata:', gmail.status);
}
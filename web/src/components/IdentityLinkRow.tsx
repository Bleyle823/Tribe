import { absoluteServiceUrl, hashscanAccountUrl } from '../lib/identityLinks';

export function IdentityExternalLink({ href, label }: { href: string; label: string }) {
  if (!href) return null;
  return (
    <a className="identity-link" href={href} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}

export function HederaAccountLink({ account }: { account: string }) {
  if (!account.trim()) return null;
  const href = hashscanAccountUrl(account);
  return (
    <a className="identity-link identity-link--mono" href={href} target="_blank" rel="noopener noreferrer" title="View on Hashscan">
      {account}
    </a>
  );
}

export function ServiceEndpointLinks({
  mcpUrl,
  a2aUrl,
  x402Url,
  endpoint,
}: {
  mcpUrl?: string;
  a2aUrl?: string;
  x402Url?: string;
  endpoint?: string;
}) {
  const rows = [
    { key: 'MCP', url: mcpUrl },
    { key: 'A2A', url: a2aUrl },
    { key: 'x402', url: x402Url },
    { key: 'API', url: endpoint },
  ].filter((r) => r.url?.trim());
  if (!rows.length) return null;
  return (
    <ul className="identity-service-list">
      {rows.map((r) => (
        <li key={r.key}>
          <span>{r.key}</span>
          <a className="identity-link identity-link--mono" href={absoluteServiceUrl(r.url!)} target="_blank" rel="noopener noreferrer">
            {r.url}
          </a>
        </li>
      ))}
    </ul>
  );
}
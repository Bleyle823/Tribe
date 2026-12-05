/**
 * Desk / Web3 role icons — alternative to generic BotAvatar blobs for researcher, scout, CFO.
 */

export type DeskRoleKey = 'researcher' | 'scout' | 'cfo' | string;

const ROLE_META: Record<string, { label: string; accent: string }> = {
  researcher: { label: 'Researcher', accent: '#c4a574' },
  scout: { label: 'Scout', accent: '#7eb6ff' },
  cfo: { label: 'CFO', accent: '#e07a5f' },
};

function resolveRole(role: string): keyof typeof ROLE_META | 'agent' {
  const k = role.replace(/^bot:/, '').toLowerCase();
  if (k in ROLE_META) return k as keyof typeof ROLE_META;
  if (k.includes('research')) return 'researcher';
  if (k.includes('scout')) return 'scout';
  if (k.includes('cfo')) return 'cfo';
  return 'agent';
}

function IconResearcher({ accent }: { accent: string }) {
  return (
    <>
      <circle cx="50" cy="50" r="38" fill={accent} opacity="0.22" />
      <rect x="28" y="32" width="44" height="52" rx="6" fill={accent} />
      <rect x="34" y="40" width="32" height="4" rx="2" fill="#1c1c1c" opacity="0.35" />
      <rect x="34" y="50" width="28" height="3" rx="1.5" fill="#1c1c1c" opacity="0.25" />
      <rect x="34" y="58" width="24" height="3" rx="1.5" fill="#1c1c1c" opacity="0.25" />
      <circle cx="62" cy="62" r="10" fill="#fff8ef" stroke={accent} strokeWidth="2.5" />
      <line x1="69" y1="69" x2="78" y2="78" stroke={accent} strokeWidth="3" strokeLinecap="round" />
    </>
  );
}

function IconScout({ accent }: { accent: string }) {
  return (
    <>
      <circle cx="50" cy="50" r="38" fill={accent} opacity="0.2" />
      <circle cx="50" cy="50" r="26" fill="none" stroke={accent} strokeWidth="3" />
      <circle cx="50" cy="50" r="14" fill="none" stroke={accent} strokeWidth="2" opacity="0.7" />
      <line x1="50" y1="50" x2="72" y2="34" stroke={accent} strokeWidth="3" strokeLinecap="round" />
      <circle cx="72" cy="34" r="5" fill={accent} />
    </>
  );
}

function IconCfo({ accent }: { accent: string }) {
  return (
    <>
      <rect x="22" y="36" width="56" height="44" rx="8" fill={accent} />
      <path d="M22 48h56" stroke="#1c1c1c" strokeWidth="2" opacity="0.2" />
      <circle cx="50" cy="58" r="8" fill="#fff8ef" stroke="#1c1c1c" strokeWidth="1.5" opacity="0.9" />
      <rect x="38" y="68" width="24" height="6" rx="3" fill="#1c1c1c" opacity="0.25" />
    </>
  );
}

function IconAgent({ accent }: { accent: string }) {
  return (
    <>
      <circle cx="50" cy="42" r="16" fill={accent} />
      <path d="M24 78c4-14 18-22 26-22s22 8 26 22" fill={accent} opacity="0.85" />
    </>
  );
}

export function AgentRoleIcon({
  role,
  size = 40,
  className,
  title,
}: {
  role: DeskRoleKey;
  size?: number;
  className?: string;
  title?: string;
}) {
  const key = resolveRole(role);
  const accent = ROLE_META[key === 'agent' ? 'researcher' : key]?.accent ?? '#8ab4ff';
  const label = title ?? ROLE_META[key === 'agent' ? 'researcher' : key]?.label ?? 'Agent';
  const glyph =
    key === 'researcher' ? (
      <IconResearcher accent={accent} />
    ) : key === 'scout' ? (
      <IconScout accent={accent} />
    ) : key === 'cfo' ? (
      <IconCfo accent={accent} />
    ) : (
      <IconAgent accent={accent} />
    );
  return (
    <span
      className={`agent-role-icon ${className ?? ''}`}
      style={{ width: size, height: size, display: 'inline-flex' }}
      title={label}
      role="img"
      aria-label={label}
    >
      <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
        {glyph}
      </svg>
    </span>
  );
}
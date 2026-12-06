import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { sessionAuthHeaders } from '../lib/sessionAuth';
import { lsGet, lsSet } from '../lib/storage';
import { useStore } from '../store';
import type { OfficeAgent } from './Office3D';
import { AgentRoleIcon } from '../avatar/AgentRoleIcon';
import { EnsLabel, EnsMark, EnsNameLink } from '../components/EnsMark';
import { HederaAccountLink, ServiceEndpointLinks } from '../components/IdentityLinkRow';
import { ensExplorerNameUrl } from '../lib/identityLinks';

const Office3D = lazy(() => import('./Office3D').then((m) => ({ default: m.Office3D })));
import './desk.css';

type AgentState = {
  botId?: string;
  role: string;
  displayName?: string;
  name: string;
  description: string;
  hederaAccount: string;
  hcs14: string;
  mcpUrl?: string;
  a2aUrl?: string;
  x402Url?: string;
  endpoint?: string;
  onSepolia?: boolean;
  pose: { pose: string; line: string };
};

type BotIdentity = {
  id: string;
  name: string;
  label: string;
  ensName: string;
  ensSubname: string;
  hederaAccount: string;
  deskRole: string;
  hcs14: string;
  onSepolia?: boolean;
  mcpUrl?: string;
  a2aUrl?: string;
  x402Url?: string;
  payAsset?: string;
  endpoint?: string;
};

type Decision = {
  id: string;
  at: string;
  headline: string;
  researchSide: string;
  scoutSide: string;
  action: string;
  stakeSide: string | null;
  amount: string;
  txId: string | null;
  hcsId: string | null;
  reason: string;
  dry: boolean;
  oraclePrice: string;
};

type Receipt = { id: string; at: string; agent: string; vendor: string; amount: string; payTo: string; ref: string; dry: boolean; txId: string | null };

type TreasuryEntry = {
  id: string;
  at: string;
  kind: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string | null;
  ref: string;
  dry: boolean;
  txId: string | null;
  explorerUrl: string | null;
};

type EnsStatus = {
  network: 'sepolia';
  chainId: number;
  parent: string;
  ensLive: boolean;
  canPublish: boolean;
  canResolveOnChain: boolean;
  blockers: string[];
  explorerBase: string;
};

type LedgerRow = {
  id: string;
  at: string;
  kind: 'revenue' | 'cost';
  agentRole: string;
  vendor: string;
  amount: string;
  externalRevenue: number;
  dry: boolean;
  hashscan: string | null;
};

type DeskEconomics = {
  rows: LedgerRow[];
  qualification: {
    hasExternalRevenue: boolean;
    hasAgentSpend: boolean;
    hasOnChainRevenue: boolean;
    prizeNotes: string[];
  };
  topicId: string | null;
};

type DeskState = {
  dry: boolean;
  ensLive?: boolean;
  parent: string;
  ens: EnsStatus;
  bots: BotIdentity[];
  agents: AgentState[];
  decisions: Decision[];
  receipts: Receipt[];
  economics?: DeskEconomics;
  treasury: TreasuryEntry[];
  treasuryDry: boolean;
};

const LS_OFFICE_3D = 'tribe-desk-office-3d';

async function deskFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: { ...sessionAuthHeaders(), 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body as T;
}

export function DeskView() {
  const [state, setState] = useState<DeskState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [office, setOffice] = useState(() => lsGet(LS_OFFICE_3D) !== '0');
  const setOfficeMode = (next: boolean) => {
    setOffice(next);
    lsSet(LS_OFFICE_3D, next ? '1' : '0');
  };
  const [selected, setSelected] = useState<string | null>('researcher');
  const [hireName, setHireName] = useState('');
  type ResolvedAgent = {
    name: string;
    source: string;
    payTo?: string;
    hederaAccount?: string;
    asset?: string;
    payAsset?: string;
    payChain?: string;
    endpoint?: string;
    mcpUrl?: string;
    a2aUrl?: string;
    x402Url?: string;
    hcs14?: string;
    registryId?: string;
    consentOk?: boolean;
    accounts?: { id: string; consent: string }[];
    eac?: { agentMayEdit: string[]; ownerKeeps: string[] };
    explorerUrl?: string;
  };
  const [resolved, setResolved] = useState<ResolvedAgent | null>(null);
  const [hired, setHired] = useState<string | null>(null);
  const [publishNote, setPublishNote] = useState<string | null>(null);

  const load = useCallback(() => {
    deskFetch<DeskState>('/api/desk/state')
      .then((s) => {
        setState(s);
        void useStore.getState().loadBots();
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (scenario: 'agree' | 'disagree' | 'overcap') => {
    setBusy(true);
    setError(null);
    try {
      await deskFetch('/api/desk/decide', { method: 'POST', body: JSON.stringify({ scenario }) });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const resolve = async () => {
    setError(null);
    setHired(null);
    const name = hireName.trim();
    try {
      const found = await deskFetch<ResolvedAgent>(`/api/desk/resolve?name=${encodeURIComponent(name)}`);
      setResolved({
        ...found,
        payTo: found.hederaAccount,
        asset: found.payAsset ?? found.asset,
        endpoint: found.x402Url ?? found.endpoint,
      });
    } catch (e) {
      setResolved(null);
      setError((e as Error).message);
    }
  };

  const createSubnames = async () => {
    setBusy(true);
    setError(null);
    setPublishNote(null);
    try {
      const result = await deskFetch<{ created: string[]; skipped: string[]; failed: { label: string; error: string }[]; parentOwner: string; publisher: string }>(
        '/api/desk/ens/subnames',
        { method: 'POST', body: '{}' },
      );
      const msg = [
        result.created.length ? `Created: ${result.created.join(', ')}` : '',
        result.skipped.length ? `Already on Sepolia: ${result.skipped.join(', ')}` : '',
        result.failed.length ? `Failed: ${result.failed.map((f) => f.label).join(', ')} (use the wallet that owns ${state?.parent})` : '',
        `Publisher ${result.publisher} · parent owner ${result.parentOwner}`,
      ].filter(Boolean).join(' ');
      setPublishNote(msg);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const publishEns = async () => {
    setBusy(true);
    setError(null);
    setPublishNote(null);
    try {
      const result = await deskFetch<{ published: boolean; reason: string; txs?: number; names?: string[] }>('/api/desk/publish', { method: 'POST', body: '{}' });
      setPublishNote(result.reason);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const hire = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await deskFetch<{ brief: { brief: string }; resolved: { payTo: string } }>('/api/desk/hire', {
        method: 'POST',
        body: JSON.stringify({ name: hireName.trim() || undefined }),
      });
      setHired(`${result.brief.brief} Paid ${result.resolved.payTo}.`);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const agentKey = (a: AgentState) => a.botId ?? a.role;
  const agents: OfficeAgent[] = (state?.agents ?? []).map((a) => ({
    role: agentKey(a),
    title: a.displayName ?? a.role,
    name: a.name,
    color: '#c4a574',
    pose: a.pose.pose,
    line: a.pose.line,
  }));
  const pickAgent = (a: AgentState) => {
    const key = agentKey(a);
    setSelected(key);
    if (a.botId) useStore.getState().selectBot(a.botId);
  };

  return (
    <main className="desk">
      <header className="desk__bar">
        <div>
          <h1>Web3 Desk</h1>
          <p>{state ? `${state.dry ? 'Dry run. No Hedera key is set, so nothing is submitted.' : 'Live on Hedera testnet.'} Parent ${state.parent}` : 'Loading the desk.'}</p>
        </div>
        <div className="desk__view-toggle segmented" role="group" aria-label="Desk view">
          <button type="button" className={office ? 'is-active' : ''} onClick={() => setOfficeMode(true)} aria-pressed={office}>
            3D office
          </button>
          <button type="button" className={!office ? 'is-active' : ''} onClick={() => setOfficeMode(false)} aria-pressed={!office}>
            Agent cards
          </button>
        </div>
      </header>
      {state && (
        <section className="desk__web3-strip" aria-label="Web3 status">
          <span className={`desk__chip${state.dry ? ' is-dry' : ' is-live'}`}>{state.dry ? 'Desk dry run' : 'Hedera testnet'}</span>
          <span className="desk__chip desk__chip--ens">
            <EnsLabel markSize={14} href={state.parent}>{state.parent}</EnsLabel>
          </span>
          <a
            className="desk__chip desk__chip--link"
            href={ensExplorerNameUrl(state.parent)}
            target="_blank"
            rel="noopener noreferrer"
            title={`View ${state.parent} and agent subnames on Sepolia`}
          >
            Namespace on Sepolia
          </a>
          {state.ensLive ? <span className="desk__chip desk__chip--live">ENS Sepolia</span> : null}
          <span className="desk__chip">x402 · Launa</span>
          <span className={`desk__chip${state.treasuryDry ? ' is-dry' : ''}`}>Treasury {state.treasuryDry ? 'dry' : 'live'}</span>
          <button type="button" className="desk__chip desk__chip--btn" disabled={busy} onClick={() => void createSubnames()}>
            Create desk subnames
          </button>
          {state.ens?.canPublish ? (
            <button type="button" className="desk__chip desk__chip--btn" disabled={busy} onClick={() => void publishEns()}>
              Publish agents to Sepolia
            </button>
          ) : null}
        </section>
      )}
      {state?.ens?.blockers?.length && !state.ens.canPublish ? (
        <p className="desk__hint">
          ENS setup: {state.ens.blockers.join(' ')}
          {' '}
          <a href="https://docs.ens.domains/" target="_blank" rel="noreferrer">ENS docs</a>
        </p>
      ) : null}
      {error && <p className="desk__error">{error}</p>}
      {publishNote && <p className="desk__note" role="status">{publishNote}</p>}
      <section className="desk__stage" id="desk-3d-office">
        {office ? (
        <Suspense fallback={<p className="desk__bar p">Loading the 3D office…</p>}>
          <Office3D
            agents={agents}
            selected={selected}
            onSelect={(role) => {
              const match = (state?.agents ?? []).find((a) => agentKey(a) === role);
              if (match) pickAgent(match);
              else setSelected(role);
            }}
          />
        </Suspense>
      ) : (
        <section className="desk__agents">
          {(state?.agents ?? []).map((a) => (
            <button type="button" key={agentKey(a)} className={`desk__card${selected === agentKey(a) ? ' is-selected' : ''}`} onClick={() => pickAgent(a)}>
              <span className="desk__card-icon">
                <AgentRoleIcon role={a.role} size={44} title={a.displayName ?? a.role} />
              </span>
              <strong>{a.name}</strong>
              {a.displayName && a.displayName !== a.role ? <span className="desk__card-alias">{a.displayName}</span> : null}
              <span className="desk__ens-line">
                <EnsNameLink name={a.name} markSize={13} className="desk__ens-link" onClick={(e) => e.stopPropagation()} />
                {a.onSepolia ? <span className="desk__badge">on Sepolia</span> : null}
              </span>
              <span>{a.description}</span>
              <span>{a.pose.line}</span>
              <HederaAccountLink account={a.hederaAccount} />
              <code>{a.hcs14}</code>
              <ServiceEndpointLinks mcpUrl={a.mcpUrl} a2aUrl={a.a2aUrl} x402Url={a.x402Url} endpoint={a.endpoint} />
            </button>
          ))}
        </section>
      )}
      </section>
      {!office && (
        <button type="button" className="desk__fab-3d" onClick={() => setOfficeMode(true)}>
          Show 3D office
        </button>
      )}
      {(state?.bots ?? []).length > 0 && (
        <section className="desk__team">
          <h2>Your agents</h2>
          <ul>
            {state!.bots.map((b) => (
              <li key={b.id}>
                <strong>{b.ensName || b.name}</strong>
                {b.ensName && b.name !== b.ensName ? <span className="desk__card-alias">{b.name}</span> : null}
                {b.label ? <span className="desk__card-alias">{b.label}</span> : null}
                {b.ensName ? (
                  <span className="desk__ens-line">
                    <EnsNameLink name={b.ensName} markSize={14} className="desk__ens-link" />
                    {b.onSepolia ? <span className="desk__badge">Sepolia</span> : null}
                  </span>
                ) : (
                  <span className="desk__ens-line desk__ens-line--muted">
                    <EnsMark size={14} title="ENS" />
                    <span>No subname yet</span>
                  </span>
                )}
                {b.deskRole ? <span>Desk: {b.deskRole}</span> : null}
                {b.hederaAccount ? <HederaAccountLink account={b.hederaAccount} /> : <span>No Hedera account</span>}
                <ServiceEndpointLinks mcpUrl={b.mcpUrl} a2aUrl={b.a2aUrl} x402Url={b.x402Url} endpoint={b.endpoint} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="desk__actions">
        <button type="button" disabled={busy} onClick={() => run('agree')}>They agree, stake</button>
        <button type="button" disabled={busy} onClick={() => run('disagree')}>They disagree, hold</button>
        <button type="button" disabled={busy} onClick={() => run('overcap')}>Over the cap</button>
      </section>
      <section className="desk__hire">
        <h2 className="desk__section-title desk__section-title--ens">
          <EnsMark size={20} title="ENS" />
          Hire by ENS name
        </h2>
        <form onSubmit={(e) => { e.preventDefault(); void resolve(); }}>
          <input value={hireName} onChange={(e) => setHireName(e.target.value)} placeholder={state ? `researcher.${state.parent}` : 'researcher.tribe.eth'} aria-label="ENS name" />
          <button type="submit">Resolve</button>
          <button type="button" disabled={busy || !resolved} onClick={() => void hire()}>Pay the brief</button>
        </form>
        {resolved && (
          <dl className="desk__resolve">
            <div>
              <dt>Name</dt>
              <dd>
                <EnsNameLink name={resolved.name} markSize={14} />
                <span className="desk__resolve-source"> ({resolved.source === 'sepolia' ? 'Sepolia' : resolved.source})</span>
              </dd>
            </div>
            <div><dt>Payee</dt><dd><HederaAccountLink account={resolved.payTo ?? resolved.hederaAccount ?? ''} /></dd></div>
            <div><dt>Pay in</dt><dd>{resolved.payAsset ?? resolved.asset} on {resolved.payChain ?? '—'}</dd></div>
            <div><dt>Registry</dt><dd><code>{resolved.registryId ?? resolved.hcs14}</code></dd></div>
            <div><dt>Consent</dt><dd>{resolved.consentOk ? 'Valid signed account consent' : 'Unverified (republish fleet)'}</dd></div>
            {resolved.accounts?.length ? (
              <div><dt>Accounts</dt><dd><code>{JSON.stringify(resolved.accounts)}</code></dd></div>
            ) : null}
            {resolved.eac ? (
              <div>
                <dt>EAC</dt>
                <dd>Agent may edit: {resolved.eac.agentMayEdit.join(', ')} · Owner keeps: {resolved.eac.ownerKeeps.join(', ')}</dd>
              </div>
            ) : null}
            <div><dt>MCP / A2A / x402</dt><dd><ServiceEndpointLinks mcpUrl={resolved.mcpUrl} a2aUrl={resolved.a2aUrl} x402Url={resolved.x402Url ?? resolved.endpoint} endpoint={resolved.endpoint} /></dd></div>
            <div><dt>Source</dt><dd>{resolved.source === 'sepolia' ? 'Sepolia ENS (live resolve)' : 'Fleet (publish to Sepolia)'}</dd></div>
          </dl>
        )}
        {hired && <p>{hired}</p>}
      </section>
      <section className="desk__books">
        <h2>Treasury</h2>
        <p>{state?.treasuryDry ? 'Dry run: swaps are quoted and logged, not broadcast.' : 'Live treasury on Hedera testnet and the configured EVM L2.'}</p>
        <ul>
          {(state?.treasury ?? []).map((t) => (
            <li key={t.id}>
              <strong>{t.kind}</strong> {t.amountIn} {t.tokenIn} → {t.amountOut ?? '?'} {t.tokenOut}
              <span>{t.dry ? 'Quoted only' : t.txId}{t.explorerUrl ? ` · ${t.explorerUrl}` : ''}</span>
              <span>{t.ref}</span>
            </li>
          ))}
          {!(state?.treasury ?? []).length && <li>No swaps yet.</li>}
        </ul>
        <h2>Agent economics</h2>
        <p>
          Public ledger for judges:{' '}
          <a href="/api/x402/economics" target="_blank" rel="noreferrer">
            /api/x402/economics
          </a>
          {state?.economics?.topicId ? ` · HCS topic ${state.economics.topicId}` : ''}
        </p>
        {state?.economics?.qualification && (
          <ul className="desk__qual">
            <li>{state.economics.qualification.hasExternalRevenue ? '✓' : '○'} External revenue (non-builder payer)</li>
            <li>{state.economics.qualification.hasAgentSpend ? '✓' : '○'} Agent spend on-chain</li>
            <li>{state.economics.qualification.hasOnChainRevenue ? '✓' : '○'} On-chain revenue</li>
          </ul>
        )}
        <ul>
          {(state?.economics?.rows ?? []).map((r) => (
            <li key={r.id}>
              <strong>{r.kind}</strong> {r.agentRole} · {r.vendor} · {r.amount}
              {r.externalRevenue ? ' · external' : ''}
              <span>
                {r.dry ? 'Dry' : ''}
                {r.hashscan ? (
                  <>
                    {' '}
                    · <a href={r.hashscan} target="_blank" rel="noreferrer">HashScan</a>
                  </>
                ) : null}
              </span>
            </li>
          ))}
          {!(state?.economics?.rows ?? []).length && <li>No ledger lines yet — run a desk decision or external x402 brief.</li>}
        </ul>
        <h2>Books</h2>
        <ul>
          {(state?.decisions ?? []).map((d) => (
            <li key={d.id}>
              <strong>{d.action}</strong> {d.stakeSide ?? '—'} · brief {d.researchSide} · traders {d.scoutSide}
              <span>{d.reason}</span>
              <span>{d.dry ? 'Not submitted' : d.txId} {d.hcsId ? `· HCS ${d.hcsId}` : ''}</span>
            </li>
          ))}
          {(state?.receipts ?? []).map((r) => (
            <li key={r.id}>
              <strong>{r.vendor}</strong> {r.amount} to {r.payTo}
              <span>{r.dry ? 'Dry receipt' : r.txId} · {r.ref}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useStore } from '../store';
import type { OfficeAgent } from './Office3D';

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

type DeskState = {
  dry: boolean;
  parent: string;
  bots: BotIdentity[];
  agents: AgentState[];
  decisions: Decision[];
  receipts: Receipt[];
  treasury: TreasuryEntry[];
  treasuryDry: boolean;
};

async function deskFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: 'include', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body as T;
}

export function DeskView() {
  const [state, setState] = useState<DeskState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [office, setOffice] = useState(false);
  const [selected, setSelected] = useState<string | null>('researcher');
  const [hireName, setHireName] = useState('');
  const [resolved, setResolved] = useState<Record<string, string> | null>(null);
  const [hired, setHired] = useState<string | null>(null);

  const load = useCallback(() => {
    deskFetch<DeskState>('/api/desk/state').then(setState).catch((e: Error) => setError(e.message));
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
      const found = await deskFetch<Record<string, string>>(`/api/desk/resolve?name=${encodeURIComponent(name)}`);
      setResolved({
        name: found.name,
        payTo: found.hederaAccount,
        asset: found.asset,
        endpoint: found.x402Url,
        source: found.source,
      });
    } catch (e) {
      setResolved(null);
      setError((e as Error).message);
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
          <h1>Desk</h1>
          <p>{state ? `${state.dry ? 'Dry run. No Hedera key is set, so nothing is submitted.' : 'Live on Hedera testnet.'} Parent ${state.parent}` : 'Loading the desk.'}</p>
        </div>
        <button type="button" className="desk__toggle" onClick={() => setOffice((v) => !v)} aria-pressed={office}>
          {office ? 'Chat view' : '3D office'}
        </button>
      </header>
      {error && <p className="desk__error">{error}</p>}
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
              <strong>{a.displayName ?? a.name}</strong>
              <span>{a.name}</span>
              <span>{a.description}</span>
              <span>{a.pose.line}</span>
              <code>{a.hederaAccount}</code>
              <code>{a.hcs14}</code>
            </button>
          ))}
        </section>
      )}
      {(state?.bots ?? []).length > 0 && (
        <section className="desk__team">
          <h2>Your agents</h2>
          <ul>
            {state!.bots.map((b) => (
              <li key={b.id}>
                <strong>{b.name}</strong> {b.label && `· ${b.label}`}
                {b.ensName ? <span>{b.ensName}</span> : <span>No ENS subname yet</span>}
                {b.deskRole ? <span>Desk: {b.deskRole}</span> : null}
                <code>{b.hederaAccount || 'No Hedera account'}</code>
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
        <h2>Hire by name</h2>
        <form onSubmit={(e) => { e.preventDefault(); void resolve(); }}>
          <input value={hireName} onChange={(e) => setHireName(e.target.value)} placeholder={state ? `researcher.${state.parent}` : 'researcher.tribe.eth'} aria-label="ENS name" />
          <button type="submit">Resolve</button>
          <button type="button" disabled={busy || !resolved} onClick={() => void hire()}>Pay the brief</button>
        </form>
        {resolved && (
          <dl>
            <div><dt>Name</dt><dd>{resolved.name}</dd></div>
            <div><dt>Payee</dt><dd>{resolved.payTo}</dd></div>
            <div><dt>Asset</dt><dd>{resolved.asset}</dd></div>
            <div><dt>Endpoint</dt><dd>{resolved.endpoint}</dd></div>
            <div><dt>Source</dt><dd>{resolved.source}</dd></div>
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

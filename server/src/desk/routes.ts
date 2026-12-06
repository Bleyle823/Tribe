import { Hono } from 'hono';
import { desk } from './config.js';
import { decide, type Scenario } from './decide.js';
import { ensChainStatus } from '../ens/config.js';
import { createDeskSubnames, subnameOnChainStatus, DESK_SUBNAME_LABELS } from '../ens/subnames.js';
import { agentRecordJson, deskPipelineResolved, editRecord, publishToSepolia, resolveName, recordOf } from './fleet.js';
import { ensureEnsSubnamesForUser } from './botFleet.js';
import { recordForBotId } from './botFleet.js';
import { recordLedgerEntry } from './economics.js';
import { payerAccountFromTx, txIdFromPaymentHeader } from './mirror.js';
import { buy, challenge } from './x402.js';
import { economicsSummary } from './economics.js';
import { listDecisions, listReceipts, poses } from './store.js';
import { listTreasury } from '../treasury/store.js';
import { treasury } from '../treasury/config.js';
import type { Role } from './config.js';
import { requireUser, type AuthVars } from '../lib/auth.js';
import { env } from '../env.js';
import { listBots, listBotsWithEns } from '../store.js';
import { listPlugins } from '../plugins/registry.js';

export const deskApi = new Hono<AuthVars>();
deskApi.use('*', requireUser);

deskApi.get('/plugins', (c) => c.json({ plugins: listPlugins() }));

deskApi.get('/ens/status', async (c) => c.json(await ensChainStatus()));

deskApi.get('/ens/subnames', async (c) => {
  const labels = [...DESK_SUBNAME_LABELS];
  const rows = await Promise.all(labels.map((l) => subnameOnChainStatus(l)));
  return c.json({ parent: desk.parent, subnames: rows });
});

deskApi.post('/ens/subnames', async (c) => c.json(await createDeskSubnames()));

deskApi.get('/state', async (c) => {
  const user = c.get('user');
  ensureEnsSubnamesForUser(user.id);
  const poseMap = poses();
  const pipeline = await deskPipelineResolved(user.id);
  return c.json({
    dry: desk.dry,
    ensLive: desk.ensLive,
    parent: desk.parent,
    ens: await ensChainStatus(),
    bots: (await listBotsWithEns(user.id)).map((b) => ({
      id: b.id,
      name: b.name,
      label: b.label,
      ensName: b.ensName,
      ensSubname: b.ensSubname,
      hederaAccount: b.hederaAccount,
      deskRole: b.deskRole,
      hcs14: b.hcs14,
      onSepolia: b.onSepolia,
      avatarShape: b.avatarShape,
      avatarColor: b.avatarColor,
      mcpUrl: b.mcpUrl,
      a2aUrl: b.a2aUrl,
      x402Url: b.x402Url,
      payAsset: b.payAsset,
      endpoint: b.endpoint,
    })),
    agents: pipeline.map((n) => agentRecordJson(n, poseMap[n.role])),
    decisions: listDecisions(),
    receipts: listReceipts(),
    economics: economicsSummary(50),
    treasury: listTreasury(user.id),
    treasuryDry: treasury.dry,
  });
});

deskApi.get('/economics', (c) => c.json(economicsSummary(100)));

deskApi.get('/resolve', async (c) => {
  const name = c.req.query('name') ?? '';
  const found = await resolveName(name, c.get('user').id);
  if (!found) return c.json({ error: 'unknown name' }, 404);
  const { publicAgentProfile } = await import('../ens/publicResolve.js');
  return c.json(publicAgentProfile(found));
});

deskApi.post('/decide', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { scenario?: Scenario };
  const scenario = body.scenario === 'disagree' || body.scenario === 'overcap' ? body.scenario : 'agree';
  const row = await decide(scenario, c.get('user').id);
  return c.json(row);
});

deskApi.post('/fleet/:role', async (c) => {
  if (env.cursorHosted) return c.json({ error: 'fleet edits are disabled on the public demo' }, 403);
  const role = c.req.param('role') as Role;
  if (role !== 'researcher' && role !== 'scout' && role !== 'cfo') return c.json({ error: 'unknown agent' }, 404);
  const body = await c.req.json() as { description?: string; endpoint?: string; hederaAccount?: string; asAgent?: boolean };
  try {
    const next = editRecord(role, body, !!body.asAgent);
    return c.json(next);
  } catch (e) {
    return c.json({ error: (e as Error).message }, 403);
  }
});

deskApi.post('/publish', async (c) => {
  const user = c.get('user');
  ensureEnsSubnamesForUser(user.id);
  return c.json(await publishToSepolia(user.id));
});

deskApi.post('/ens/publish', async (c) => {
  const user = c.get('user');
  ensureEnsSubnamesForUser(user.id);
  return c.json(await publishToSepolia(user.id));
});

deskApi.post('/sync-ens', async (c) => {
  const user = c.get('user');
  ensureEnsSubnamesForUser(user.id);
  return c.json({ ok: true, bots: listBots(user.id).map((b) => ({ id: b.id, ensName: b.ensName, deskRole: b.deskRole })) });
});

deskApi.post('/hire', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({})) as { name?: string };
  const researchers = listBots(user.id).filter((b) => b.deskRole === 'researcher');
  const fallback = researchers[0]?.ensName || `researcher.${desk.parent}`;
  const name = body.name || fallback;
  const resolved = await resolveName(name, user.id);
  if (!resolved) return c.json({ error: 'unknown name' }, 404);
  const brief = await buy({
    agent: 'cfo',
    vendor: 'brief',
    url: resolved.x402Url,
    amount: desk.briefAmount,
    reason: 'hire the researcher',
    payeeRole: 'researcher',
    userId: user.id,
    fulfill: () => ({
      from: resolved.name,
      paidTo: resolved.hederaAccount,
      source: resolved.source,
      brief: 'HBAR holds the strike into the close. The rule reads that as YES.',
    }),
  });
  return c.json({
    resolved: {
      name: resolved.name,
      payTo: resolved.hederaAccount,
      asset: resolved.asset,
      endpoint: resolved.x402Url,
      source: resolved.source,
    },
    brief,
  });
});

deskApi.get('/a2a/bot/:botId', (c) => {
  const rec = recordForBotId(c.req.param('botId'));
  if (!rec) return c.json({ error: 'unknown agent' }, 404);
  return c.json({ name: rec.name, description: rec.description, endpoint: rec.a2aUrl, x402: rec.x402Url, botId: rec.botId, displayName: rec.displayName });
});

deskApi.get('/a2a/:role', (c) => {
  const role = c.req.param('role') as Role;
  if (role !== 'researcher' && role !== 'scout' && role !== 'cfo') return c.json({ error: 'unknown agent' }, 404);
  const rec = recordOf(role, c.get('user').id);
  return c.json({ name: rec.name, description: rec.description, endpoint: rec.a2aUrl, x402: rec.x402Url, botId: rec.botId, displayName: rec.displayName });
});

export const x402Api = new Hono();

const loggedBriefTx = new Set<string>();

async function logExternalBriefPayment(rec: { hederaAccount: string }, payHeader: string, amount: string) {
  const txId = txIdFromPaymentHeader(payHeader);
  if (!txId || loggedBriefTx.has(txId)) return;
  const payer = (await payerAccountFromTx(txId)) ?? 'unknown';
  loggedBriefTx.add(txId);
  await recordLedgerEntry({
    kind: 'revenue',
    agentRole: 'researcher',
    agentAccount: rec.hederaAccount,
    counterpartyAccount: payer,
    vendor: 'brief',
    amount,
    asset: desk.tokenId || 'HBAR',
    txId,
    dry: false,
    note: 'x402 brief (external client)',
  });
}

async function paidBrief(botId: string, c: { req: { header: (n: string) => string | undefined } }) {
  const rec = recordForBotId(botId);
  if (!rec) return null;
  const pay = c.req.header('x-payment');
  if (!pay && !desk.dry) {
    return challenge(`${desk.publicBase}/api/x402/bots/${botId}/brief`, 'The researcher brief', desk.briefAmount, rec.hederaAccount);
  }
  if (pay && !desk.dry) await logExternalBriefPayment(rec, pay, desk.briefAmount);
  return {
    from: rec.name,
    displayName: rec.displayName,
    brief: 'HBAR holds the strike into the close. The rule reads that as YES.',
    supports: 'YES',
  };
}

x402Api.get('/bots/:botId/brief', async (c) => {
  const body = await paidBrief(c.req.param('botId'), c);
  if (!body) return c.json({ error: 'unknown agent' }, 404);
  if ('x402Version' in body) return c.json(body, 402);
  return c.json(body);
});

x402Api.get('/headline', (c) => {
  const pay = c.req.header('x-payment');
  const researcher = recordOf('researcher');
  if (!pay && !desk.dry) {
    return c.json(challenge(`${desk.publicBase}/api/x402/headline`, 'A headline for the pinned market', desk.headlineAmount, researcher.hederaAccount), 402);
  }
  return c.json({ headline: 'HBAR holds the strike into the close', supports: 'YES' });
});

x402Api.get('/economics', (c) => c.json(economicsSummary(200)));

x402Api.get('/brief', async (c) => {
  const pay = c.req.header('x-payment');
  const researcher = recordOf('researcher');
  if (!pay && !desk.dry) {
    return c.json(challenge(`${desk.publicBase}/api/x402/brief`, 'The researcher brief', desk.briefAmount, researcher.hederaAccount), 402);
  }
  if (pay && !desk.dry) await logExternalBriefPayment(researcher, pay, desk.briefAmount);
  return c.json({
    from: researcher.name,
    brief: 'HBAR holds the strike into the close. The rule reads that as YES.',
    supports: 'YES',
  });
});
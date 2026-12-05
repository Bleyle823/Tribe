import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.SESSION_SECRET = 'tribe-desk-selftest-secret-value';
process.env.XAI_API_KEY = 'test';
process.env.COMPOSIO_API_KEY = 'test';
process.env.ORGO_API_KEY = 'test';
process.env.TRIBE_DESK_DRY = '1';
process.env.APP_URL = 'http://localhost:5173';
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'tribe-desk-')), 't.db');

const { decide } = await import('../server/src/desk/decide.ts');
const { editRecord, resolveName } = await import('../server/src/desk/fleet.ts');
const { buy, SpendRefused } = await import('../server/src/desk/x402.ts');

const agree = await decide('agree');
const disagree = await decide('disagree');
const over = await decide('overcap');
if (agree.action !== 'stake' || agree.stakeSide !== 'YES') throw new Error(`agree was ${agree.action}`);
if (disagree.action !== 'hold' || disagree.txId) throw new Error(`disagree was ${disagree.action}`);
if (over.action !== 'scheduled') throw new Error(`overcap was ${over.action}`);

let twice = false;
try {
  await buy({
    agent: 'researcher', vendor: 'headline', url: 'http://127.0.0.1:8787/api/x402/headline',
    amount: '1000000', reason: 'again', payeeRole: 'researcher', fulfill: () => ({}),
  });
} catch (e) {
  twice = e instanceof SpendRefused;
}
if (!twice) throw new Error('second payment was not refused');

const before = await resolveName('researcher.tribe.eth');
if (!before?.consentOk) throw new Error('consent');
editRecord('researcher', { hederaAccount: '0.0.42' }, false);
const after = await resolveName('researcher.tribe.eth');
if (after?.hederaAccount !== '0.0.42' || after.hcs14 === before.hcs14) throw new Error('resolve did not follow the record');

let blocked = false;
try { editRecord('researcher', { hederaAccount: '0.0.7' }, true); } catch { blocked = true; }
if (!blocked) throw new Error('agent was allowed to change the account');

console.log('desk ok', agree.action, disagree.action, over.action);

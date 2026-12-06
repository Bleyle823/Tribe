import { loadDotenv } from './load-dotenv.js';

loadDotenv();
const { db } = await import('../src/db.js');
const { fullEnsName, ensureEnsSubnamesForUser } = await import('../src/desk/botFleet.js');
const { publishToSepolia, resolveName } = await import('../src/desk/fleet.js');
const { publicClient } = await import('../src/ens/sepolia.js');

const u = (db.prepare('SELECT id FROM users LIMIT 1').get() as { id: string }).id;
ensureEnsSubnamesForUser(u);
console.log('publish', await publishToSepolia(u));

const bots = db.prepare(
  `SELECT id, ens_subname FROM bots WHERE user_id=? AND COALESCE(kind,'agent')<>'room' AND COALESCE(hidden,0)=0 AND COALESCE(ens_subname,'')<>''`,
).all(u) as { id: string; ens_subname: string }[];

const client = publicClient();
let ok = 0;
for (const b of bots) {
  const name = fullEnsName(b.ens_subname);
  const resolved = await resolveName(name, u);
  const hedera = await client.getEnsText({ name, key: 'hedera-account' }).catch(() => null);
  const good = resolved?.source === 'sepolia' && !!resolved.hederaAccount;
  if (good) ok++;
  const eac = await client.getEnsText({ name, key: 'eac' }).catch(() => null);
  const accounts = await client.getEnsText({ name, key: 'accounts' }).catch(() => null);
  const registry = await client.getEnsText({ name, key: 'registry' }).catch(() => null);
  console.log(name, {
    source: resolved?.source,
    hedera: resolved?.hederaAccount,
    chainHedera: hedera,
    registry,
    eac: eac ? 'set' : 'missing',
    accounts: accounts ? 'set' : 'missing',
    consentOk: resolved?.consentOk,
    botId: b.id,
  });
}
console.log(`verified ${ok}/${bots.length} names with Sepolia resolve`);
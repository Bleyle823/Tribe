import { loadDotenv } from './load-dotenv.js';

loadDotenv();
const { db } = await import('../src/db.js');
const { publishToSepolia, resolveName } = await import('../src/desk/fleet.js');
const { publicClient } = await import('../src/ens/sepolia.js');

const u = (db.prepare('SELECT id FROM users LIMIT 1').get() as { id: string }).id;
console.log('publish', await publishToSepolia(u));
const parent = (process.env.ENS_PARENT ?? 'bleyleteam.eth').toLowerCase();
for (const role of ['researcher', 'scout', 'cfo']) {
  const name = `${role}.${parent}`;
  const resolved = await resolveName(name, u);
  const client = publicClient();
  const hedera = await client.getEnsText({ name, key: 'hedera-account' });
  console.log(name, { source: resolved?.source, hedera: resolved?.hederaAccount, chainHedera: hedera });
}
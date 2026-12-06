/**
 * Publish all desk agents for every user to Sepolia (requires ENS_LIVE=1).
 *   cd server && npx tsx scripts/ens-e2e-publish.ts
 */
import { loadDotenv } from './load-dotenv.js';

loadDotenv();
process.env.TRIBE_DESK_DRY ??= '1';

const { db } = await import('../src/db.js');
const { publishToSepolia, resolveName } = await import('../src/desk/fleet.js');

const users = db.prepare('SELECT id FROM users').all() as { id: string }[];
if (!users.length) {
  console.error('No users in DB');
  process.exit(1);
}
const parent = (process.env.ENS_PARENT ?? 'bleyleteam.eth').toLowerCase();
for (const { id } of users) {
  try {
    const pub = await publishToSepolia(id);
    console.log(`user ${id}`, JSON.stringify(pub));
  } catch (e) {
    console.log(`user ${id} publish error`, (e as Error).message?.slice(0, 120));
  }
  const name = `researcher.${parent}`;
  const resolved = await resolveName(name, id);
  console.log(
    `resolve ${name}`,
    resolved ? { source: resolved.source, hedera: resolved.hederaAccount, onSepolia: (resolved as { onSepolia?: boolean }).onSepolia } : null,
  );
}
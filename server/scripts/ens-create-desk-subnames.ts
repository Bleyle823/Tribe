/**
 * Create researcher / scout / cfo subnames under ENS_PARENT on Sepolia (ENSv2).
 *
 *   cd server && npx tsx scripts/ens-create-desk-subnames.ts
 *
 * SEPOLIA_PRIVATE_KEY must control bleyleteam.eth (or hold REGISTRAR on its registry).
 * The wallet in .env today must match the owner shown on https://sepolia.app.ens.domains/<ENS_PARENT>
 */
import { createDeskSubnames } from '../src/ens/subnames.js';

const result = await createDeskSubnames();
console.log(JSON.stringify(result, null, 2));
if (result.failed.length) process.exit(1);
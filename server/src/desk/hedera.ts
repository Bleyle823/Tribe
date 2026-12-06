import crypto from 'node:crypto';
import { desk, ROLES, type Role } from './config.js';
import { parsePrivateKey, walletFor } from './agentWallet.js';
import { recordOf } from './fleet.js';
import { putSetting, saveFleet } from './store.js';
import type { LedgerRow } from './store.js';

export type ChainWrite = { id: string; dry: boolean; hashscan: string | null };

function hashscan(txId: string) {
  return `https://hashscan.io/testnet/transaction/${txId}`;
}

/** Submit the decision JSON to the HCS topic. Dry runs keep the message and do not invent a transaction. */
export async function logDecision(body: unknown): Promise<ChainWrite> {
  const message = JSON.stringify(body);
  if (desk.dry || !desk.topicId) {
    const id = `local-${crypto.createHash('sha256').update(message).digest('hex').slice(0, 16)}`;
    return { id, dry: true, hashscan: null };
  }
  const sdk = await import('@hashgraph/sdk');
  const client = await clientOf(sdk);
  const tx = await new sdk.TopicMessageSubmitTransaction()
    .setTopicId(sdk.TopicId.fromString(desk.topicId))
    .setMessage(message)
    .execute(client);
  const id = tx.transactionId.toString();
  return { id, dry: false, hashscan: hashscan(id) };
}

/** Stake HBAR on the Predera market. Over-cap stakes are not sent here. */
export async function stake(side: 'YES' | 'NO', tinybar: number): Promise<ChainWrite> {
  if (desk.dry || !desk.marketAddress) {
    return { id: `unstaked-${side.toLowerCase()}`, dry: true, hashscan: null };
  }
  const sdk = await import('@hashgraph/sdk');
  const client = await clientOf(sdk);
  const tx = await new sdk.ContractExecuteTransaction()
    .setContractId(sdk.ContractId.fromEvmAddress(0, 0, desk.marketAddress))
    .setGas(400_000)
    .setPayableAmount(sdk.Hbar.fromTinybars(tinybar))
    .setFunction('stake', new sdk.ContractFunctionParameters().addUint256(Number(desk.marketId)).addBool(side === 'YES'))
    .execute(client);
  const id = tx.transactionId.toString();
  return { id, dry: false, hashscan: hashscan(id) };
}

/** Schedule the Predera stake for the owner to sign. The agent key does not sign the inner call. */
export async function scheduleStake(side: 'YES' | 'NO', tinybar: number): Promise<ChainWrite> {
  const owner = process.env.HEDERA_OWNER_ACCOUNT ?? '';
  if (desk.dry || !desk.marketAddress || !owner) {
    return { id: `scheduled-${side.toLowerCase()}`, dry: true, hashscan: null };
  }
  const sdk = await import('@hashgraph/sdk');
  const client = await clientOf(sdk);
  const inner = new sdk.ContractExecuteTransaction()
    .setContractId(sdk.ContractId.fromEvmAddress(0, 0, desk.marketAddress))
    .setGas(400_000)
    .setPayableAmount(sdk.Hbar.fromTinybars(tinybar))
    .setFunction('stake', new sdk.ContractFunctionParameters().addUint256(Number(desk.marketId)).addBool(side === 'YES'));
  const tx = await new sdk.ScheduleCreateTransaction()
    .setScheduledTransaction(inner)
    .setPayerAccountId(sdk.AccountId.fromString(owner))
    .setScheduleMemo(`tribe stake ${side}`)
    .execute(client);
  const id = tx.transactionId.toString();
  return { id, dry: false, hashscan: hashscan(id) };
}

let railsTask: Promise<void> | null = null;

/** Create the payment token and the decision topic once a Hedera key is set. Dry runs skip this. */
export function ensureRails(): Promise<void> {
  if (desk.dry || !desk.operatorId || !desk.operatorKey) return Promise.resolve();
  if (desk.tokenId && desk.topicId) return Promise.resolve();
  if (!railsTask) {
    railsTask = createRails().catch((err) => {
      railsTask = null;
      throw err;
    });
  }
  return railsTask;
}

async function createRails() {
  const sdk = await import('@hashgraph/sdk');
  const client = await clientOf(sdk);
  const key = await parsePrivateKey(desk.operatorKey);
  const hbarOnly = process.env.TRIBE_X402_HBAR_ONLY === '1';
  if (!desk.tokenId && !hbarOnly) {
    const tx = await new sdk.TokenCreateTransaction()
      .setTokenName('Tribe Pay')
      .setTokenSymbol('TRIBE')
      .setDecimals(0)
      .setInitialSupply(1_000_000_000)
      .setTreasuryAccountId(desk.operatorId)
      .setAdminKey(key)
      .setSupplyKey(key)
      .execute(client);
    const id = (await tx.getReceipt(client)).tokenId?.toString();
    if (!id) throw new Error('Hedera did not return a token id');
    putSetting('hederaTokenId', id);
  }
  if (!desk.topicId) {
    const tx = await new sdk.TopicCreateTransaction()
      .setTopicMemo('tribe decisions')
      .setAdminKey(key)
      .setSubmitKey(key)
      .execute(client);
    const id = (await tx.getReceipt(client)).topicId?.toString();
    if (!id) throw new Error('Hedera did not return a topic id');
    putSetting('hederaTopicId', id);
  }
  for (const role of ROLES) {
    const rec = recordOf(role);
    const next = { ...rec };
    if (desk.tokenId && (!rec.asset || rec.asset === 'HBAR')) next.asset = desk.tokenId;
    if (desk.topicId && !rec.hcsTopic) next.hcsTopic = desk.topicId;
    if (next.asset !== rec.asset || next.hcsTopic !== rec.hcsTopic) saveFleet(role, next);
  }
}

async function clientOf(sdk: typeof import('@hashgraph/sdk')) {
  const client = sdk.Client.forTestnet();
  client.setOperator(desk.operatorId, await parsePrivateKey(desk.operatorKey));
  return client;
}

/** Sign an HTS (or HBAR) transfer whose fee payer is the x402 facilitator. Debits `payerAccount` with `payerKey`. */
export async function signExactTransfer(opts: {
  payerAccount: string;
  payerKey: string;
  payTo: string;
  amount: string;
  asset: string;
  feePayer: string;
}): Promise<string> {
  const sdk = await import('@hashgraph/sdk');
  const client = await clientOf(sdk);
  const tx = new sdk.TransferTransaction();
  tx.setTransactionId(sdk.TransactionId.generate(sdk.AccountId.fromString(opts.feePayer)));
  const from = sdk.AccountId.fromString(opts.payerAccount);
  if (!opts.asset || opts.asset === 'HBAR' || opts.asset === '0.0.0') {
    tx.addHbarTransfer(from, sdk.Hbar.fromTinybars(-Number(opts.amount)));
    tx.addHbarTransfer(opts.payTo, sdk.Hbar.fromTinybars(Number(opts.amount)));
  } else {
    const token = sdk.TokenId.fromString(opts.asset);
    tx.addTokenTransfer(token, from, -Number(opts.amount));
    tx.addTokenTransfer(token, opts.payTo, Number(opts.amount));
  }
  const frozen = await tx.freezeWith(client);
  const signed = await frozen.sign(await parsePrivateKey(opts.payerKey));
  return Buffer.from(signed.toBytes()).toString('base64');
}

/** On-chain spend from an agent account (inference, data vendors) without x402. */
export async function transferFromAgent(opts: {
  agent: Role;
  payTo: string;
  amount: string;
  asset: string;
  memo: string;
}): Promise<ChainWrite> {
  const wallet = walletFor(opts.agent);
  if (desk.dry || !wallet.privateKey) {
    const id = `dry-transfer-${opts.agent}-${crypto.createHash('sha256').update(opts.memo).digest('hex').slice(0, 12)}`;
    return { id, dry: true, hashscan: null };
  }
  const sdk = await import('@hashgraph/sdk');
  const client = sdk.Client.forTestnet();
  client.setOperator(wallet.accountId, await parsePrivateKey(wallet.privateKey!));
  const tx = new sdk.TransferTransaction().setTransactionMemo(opts.memo.slice(0, 100));
  if (!opts.asset || opts.asset === 'HBAR' || opts.asset === '0.0.0') {
    tx.addHbarTransfer(wallet.accountId, sdk.Hbar.fromTinybars(-Number(opts.amount)));
    tx.addHbarTransfer(opts.payTo, sdk.Hbar.fromTinybars(Number(opts.amount)));
  } else {
    const token = sdk.TokenId.fromString(opts.asset);
    tx.addTokenTransfer(token, wallet.accountId, -Number(opts.amount));
    tx.addTokenTransfer(token, opts.payTo, Number(opts.amount));
  }
  const executed = await tx.execute(client);
  const receipt = await executed.getReceipt(client);
  if (receipt.status.toString() !== 'SUCCESS') throw new Error(`transfer failed: ${receipt.status}`);
  const id = executed.transactionId.toString();
  return { id, dry: false, hashscan: hashscan(id) };
}

/** Publish a ledger line to the same HCS topic as desk decisions. */
export async function logAgentLedger(row: LedgerRow): Promise<ChainWrite> {
  const body = { type: 'agent-ledger', ...row };
  return logDecision(body);
}

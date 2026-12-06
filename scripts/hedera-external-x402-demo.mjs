#!/usr/bin/env node
/**
 * Pays a researcher brief from an external Hedera account (qualifying counterparty).
 * Requires: SERVER_URL, EXTERNAL_PAYER_ACCOUNT, EXTERNAL_PAYER_PRIVATE_KEY,
 *           optional RESEARCHER_BOT_ID (else fetches /api/x402/brief challenge).
 */
import { TransferTransaction, Client, PrivateKey, Hbar, AccountId, TransactionId } from '@hashgraph/sdk';

const base = (process.env.SERVER_URL ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
const facilitator = 'https://testnet.facilitator.launa.dev';
const feePayer = '0.0.9839454';
const payerId = process.env.EXTERNAL_PAYER_ACCOUNT;
const payerKey = process.env.EXTERNAL_PAYER_PRIVATE_KEY;

if (!payerId || !payerKey) {
  console.error('Set EXTERNAL_PAYER_ACCOUNT and EXTERNAL_PAYER_PRIVATE_KEY');
  process.exit(1);
}

const briefPath = process.env.RESEARCHER_BOT_ID
  ? `/api/x402/bots/${process.env.RESEARCHER_BOT_ID}/brief`
  : '/api/x402/brief';

const probe = await fetch(`${base}${briefPath}`);
if (probe.status !== 402) {
  console.error('Expected 402, got', probe.status, await probe.text());
  process.exit(1);
}
const challenge = await probe.json();
const client = Client.forTestnet();
client.setOperator(payerId, payerKey);

const tx = new TransferTransaction();
tx.setTransactionId(TransactionId.generate(AccountId.fromString(feePayer)));
if (!challenge.asset || challenge.asset === 'HBAR' || challenge.asset === '0.0.0') {
  tx.addHbarTransfer(payerId, Hbar.fromTinybars(-Number(challenge.amount)));
  tx.addHbarTransfer(challenge.payTo, Hbar.fromTinybars(Number(challenge.amount)));
} else {
  const { TokenId } = await import('@hashgraph/sdk');
  const token = TokenId.fromString(challenge.asset);
  tx.addTokenTransfer(token, payerId, -Number(challenge.amount));
  tx.addTokenTransfer(token, challenge.payTo, Number(challenge.amount));
}
const frozen = await tx.freezeWith(client);
const signed = await frozen.sign(PrivateKey.fromString(payerKey));
const transaction = Buffer.from(signed.toBytes()).toString('base64');

const settled = await fetch(`${facilitator}/settle`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    x402Version: 2,
    resource: challenge.resource,
    accepted: challenge,
    payload: { transaction },
  }),
});
const body = await settled.json();
if (!body.success) {
  console.error('Settle failed', body);
  process.exit(1);
}
console.log('Settled tx:', body.transactionId);
console.log('Hashscan:', `https://hashscan.io/testnet/transaction/${body.transactionId}`);

const paid = await fetch(`${base}${briefPath}`, {
  headers: { 'x-payment': JSON.stringify({ transactionId: body.transactionId }) },
});
console.log('Brief response', paid.status, await paid.json());
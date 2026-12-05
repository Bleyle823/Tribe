import { setting } from './store.js';

/** Desk settings. A missing Hedera key keeps the desk in a dry run: nothing is signed or submitted. */
export const desk = {
  get dry() {
    return process.env.TRIBE_DESK_DRY === '1' || !process.env.HEDERA_PRIVATE_KEY;
  },
  get parent() {
    return (process.env.ENS_PARENT ?? 'tribe.eth').toLowerCase();
  },
  get sepoliaRpc() {
    return process.env.SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com';
  },
  get ensLive() {
    return process.env.ENS_LIVE === '1';
  },
  facilitator: 'https://testnet.facilitator.launa.dev',
  feePayer: '0.0.9839454',
  network: 'hedera:testnet' as const,
  get operatorId() {
    return process.env.HEDERA_ACCOUNT_ID ?? '';
  },
  get operatorKey() {
    return process.env.HEDERA_PRIVATE_KEY ?? '';
  },
  get tokenId() {
    return process.env.HEDERA_TOKEN_ID || setting('hederaTokenId') || '';
  },
  get topicId() {
    return process.env.HEDERA_HCS_TOPIC || setting('hederaTopicId') || '';
  },
  get marketAddress() {
    return process.env.HEDERA_MARKET_ADDRESS ?? '';
  },
  get marketId() {
    return process.env.HEDERA_MARKET_ID ?? '0';
  },
  get conditionId() {
    return process.env.POLYMARKET_CONDITION_ID ?? '';
  },
  /** Menu price of a headline, in the HTS token's smallest unit. */
  headlineAmount: process.env.HEADLINE_AMOUNT ?? '1000000',
  /** Menu price of a brief. */
  briefAmount: process.env.BRIEF_AMOUNT ?? '2000000',
  /** Stake size in tinybar. The model never changes this. */
  get stakeTinybar() {
    return Number(process.env.STAKE_TINYBAR ?? 10_000_000);
  },
  /** A stake above this is scheduled and waits for the owner. */
  get capTinybar() {
    return Number(process.env.STAKE_CAP_TINYBAR ?? 50_000_000);
  },
  /** Per-call cap for an x402 payment, in the token's smallest unit. */
  get payCap() {
    return BigInt(process.env.X402_CAP_AMOUNT ?? '5000000');
  },
  get publicBase() {
    return (process.env.SERVER_URL ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
  },
};

export type Role = 'researcher' | 'scout' | 'cfo';
export const ROLES: Role[] = ['researcher', 'scout', 'cfo'];

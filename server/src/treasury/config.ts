import { desk } from '../desk/config.js';

/** Caps, chain config, and allowlists for treasury swaps (Hedera + one EVM L2). */
export const treasury = {
  get dry() {
    return desk.dry || process.env.TRIBE_TREASURY_DRY === '1';
  },
  get mirrorBase() {
    return (process.env.HEDERA_MIRROR_URL ?? 'https://testnet.mirrornode.hedera.com/api/v1').replace(/\/$/, '');
  },
  /** Max HBAR tinybar per swap when tokenIn is HBAR. */
  get swapCapTinybar() {
    return BigInt(process.env.TREASURY_SWAP_CAP_TINYBAR ?? process.env.STAKE_CAP_TINYBAR ?? '50000000');
  },
  /** Max HTS units per swap for non-HBAR token in. */
  get swapCapToken() {
    return BigInt(process.env.TREASURY_SWAP_CAP_TOKEN ?? String(desk.payCap));
  },
  get evmRpc() {
    return process.env.EVM_RPC_URL ?? 'https://sepolia.base.org';
  },
  get evmChainId() {
    return Number(process.env.EVM_CHAIN_ID ?? 84_532);
  },
  get evmPrivateKey() {
    return process.env.EVM_TREASURY_PRIVATE_KEY ?? '';
  },
  get evmCapWei() {
    return BigInt(process.env.TREASURY_EVM_CAP_WEI ?? '500000000000000000');
  },
  get evmCapToken() {
    return BigInt(process.env.TREASURY_EVM_CAP_AMOUNT ?? process.env.TREASURY_SWAP_CAP_TOKEN ?? '5000000');
  },
  /** Comma-separated 0x router addresses. */
  routerAllowlist(): string[] {
    const raw = process.env.EVM_ROUTER_ALLOWLIST ?? '';
    return raw.split(',').map((s) => s.trim().toLowerCase()).filter((s) => s.startsWith('0x'));
  },
  /** Hedera contract id for SaucerSwap-style router (0.0.x). */
  get hederaSwapRouter() {
    return (process.env.HEDERA_SWAP_ROUTER ?? '').trim();
  },
  /** HTS token ids allowed as swap legs; empty means HBAR + desk.tokenId only. */
  hederaTokenAllowlist(): string[] {
    const raw = process.env.TREASURY_HEDERA_TOKENS ?? '';
    const fromEnv = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const base = [desk.tokenId].filter(Boolean);
    return [...new Set([...fromEnv, ...base])];
  },
  /** ERC-20 addresses allowed on the configured EVM chain. */
  evmTokenAllowlist(): string[] {
    const raw = process.env.TREASURY_EVM_TOKENS ?? '';
    return raw.split(',').map((s) => s.trim().toLowerCase()).filter((s) => s.startsWith('0x'));
  },
  /** Wallet whose Polymarket open positions are summarized (defaults to empty = no positions). */
  get polymarketWallet() {
    return (process.env.POLYMARKET_WALLET ?? '').trim();
  },
  get oneInchKey() {
    return process.env.ONEINCH_API_KEY ?? '';
  },
  explorerEvm(txHash: string): string {
    const id = treasury.evmChainId;
    if (id === 84_532) return `https://sepolia.basescan.org/tx/${txHash}`;
    if (id === 42_161_614) return `https://sepolia.arbiscan.io/tx/${txHash}`;
    return `https://blockscan.com/tx/${txHash}`;
  },
  hashscan(txId: string) {
    return `https://hashscan.io/testnet/transaction/${txId}`;
  },
};
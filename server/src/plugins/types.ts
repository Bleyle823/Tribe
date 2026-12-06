import type { ActivityKind } from '../types.js';

export type PluginToolCtx = { userId: string; botId: string };

export type PluginToolResult = { output: string; summary?: string; endTurn?: boolean };

export type PluginToolImpl = (args: Record<string, unknown>, ctx: PluginToolCtx) => Promise<PluginToolResult>;

export type PluginToolDef = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  activity: ActivityKind;
  label: string;
  impl: PluginToolImpl;
};

export type PluginManifest = {
  id: string;
  name: string;
  version: string;
  description: string;
  /** Env var that must be `1` or non-empty to enable; empty = always try register. */
  enableEnv?: string;
  track?: 'uniswap' | 'hedera' | 'runway' | 'both';
  tools: PluginToolDef[];
};
import fs from 'node:fs';
import { box } from './box.js';
import { env } from './env.js';

/**
 * The folder on the shared computer that holds each bot's browser profile and Library files.
 * Computers set up before Tribe may still use `/root/bothq` or `/root/grokbot`; server/box/hqlib.py
 * applies the same rule.
 */
const CURRENT = '/root/tribe';
const LEGACY_BOTHQ = '/root/bothq';
const LEGACY_GROKBOT = '/root/grokbot';

function pickBoxData(hasTribe: boolean, hasBothq: boolean, hasGrokbot: boolean): string {
  if (hasTribe) return CURRENT;
  if (hasBothq) return LEGACY_BOTHQ;
  if (hasGrokbot) return LEGACY_GROKBOT;
  return CURRENT;
}

let boxData = env.localBox
  ? pickBoxData(fs.existsSync(CURRENT), fs.existsSync(LEGACY_BOTHQ), fs.existsSync(LEGACY_GROKBOT))
  : CURRENT;

export const libraryRoot = () => `${boxData}/files`;
export const profilesRoot = () => `${boxData}/profiles`;

/** Without TRIBE_LOCAL the computer is reached through Orgo's API: ask it once which folder it has. */
export async function resolveBoxData(): Promise<void> {
  if (env.localBox || !env.orgoComputerId) return;
  const r = await box.bash(
    `[ -d ${CURRENT} ] && echo tribe; [ -d ${LEGACY_BOTHQ} ] && echo bothq; [ -d ${LEGACY_GROKBOT} ] && echo grokbot; true`,
    30,
  );
  const out = r.output;
  boxData = pickBoxData(/\btribe\b/.test(out), /\bbothq\b/.test(out), /\bgrokbot\b/.test(out));
}
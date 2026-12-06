import crypto from 'node:crypto';
import { desk, type Role } from './config.js';

/** HCS-14 style id. The domain is the ENS name. The native id is the Hedera account. */
export function hcs14(domain: string, account: string) {
  const nativeId = `hedera:testnet:${account}`;
  const id = `hcs14:1:${crypto.createHash('sha256').update(`${domain}\n${nativeId}`).digest('hex')}`;
  return { id, domain, nativeId };
}

export function consentMessage(subject: string, account: string) {
  return `tribe-consent:${subject}:${account}`;
}

function consentKey() {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET !== 'change-me-to-a-long-random-string'
    ? process.env.SESSION_SECRET
    : 'tribe-desk-dev';
}

/** Owner consent that this agent may operate the account. HMAC stands in until an EVM key is set. */
export function signConsent(role: Role | string, account: string, botId?: string) {
  const subject = botId ?? role;
  return crypto.createHmac('sha256', consentKey()).update(consentMessage(subject, account)).digest('hex');
}

export function consentValid(role: Role | string, account: string, signature: string, botId?: string) {
  const expect = signConsent(role, account, botId);
  const a = Buffer.from(expect);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function agentMayEdit(field: string) {
  return field === 'description' || field === 'endpoint';
}

const PROVISIONAL: Record<Role, string> = {
  researcher: '0.0.8000001',
  scout: '0.0.8000002',
  cfo: '0.0.8000003',
};

export function accountFor(role: Role) {
  const fromEnv = process.env[`HEDERA_${role.toUpperCase()}_ACCOUNT`];
  if (fromEnv) return fromEnv;
  if (role === 'cfo' && desk.operatorId) return desk.operatorId;
  return PROVISIONAL[role] ?? '';
}

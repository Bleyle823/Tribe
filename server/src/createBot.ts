import { db, now } from './db.js';
import { env } from './env.js';
import { newId } from './lib/ids.js';
import { hub } from './lib/hub.js';
import { getBot } from './store.js';
import { assignEngine, provisionEngine } from './engine.js';
import type { AvatarColor, AvatarShape, DeskRole } from './types.js';
import { normalizeSubname, patchBotIdentity } from './desk/botFleet.js';

const SHAPES: AvatarShape[] = ['blob', 'pebble', 'bean', 'egg', 'squircle', 'tablet', 'capsule', 'cylinder', 'hex', 'gem', 'crystal', 'wedge', 'shield', 'dome', 'arch', 'cloud', 'teardrop', 'leaf', 'square', 'sparkle', 'clover', 'flower', 'heart', 'house', 'star'];
const COLORS: AvatarColor[] = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'violet', 'magenta', 'gray'];

function hashPick<T>(id: string, list: T[]): T {
  let h = 0x811c9dc5;
  for (const ch of id) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return list[h % list.length];
}

const agentCountAll = () =>
  (db.prepare("SELECT COUNT(*) n FROM bots WHERE COALESCE(kind,'agent')<>'room' AND COALESCE(hidden,0)=0").get() as any).n as number;

/** On a shared dev instance each account gets its own roster; in production the Orgo computer caps bots for everyone. */
const agentCountForCapacity = (userId: string) => {
  if (!env.localOnly) return agentCountAll();
  return (
    db.prepare("SELECT COUNT(*) n FROM bots WHERE user_id=? AND COALESCE(kind,'agent')<>'room' AND COALESCE(hidden,0)=0").get(userId) as any
  ).n as number;
};

/** Thrown for things the user can fix; the message is shown to them. */
export class UserError extends Error {}

export function createBot(userId: string, b: {
  name: string;
  label?: string;
  description?: string;
  instructions?: string;
  avatarShape?: string;
  avatarColor?: string;
  mode?: string;
  isPrimary?: boolean;
  ensSubname?: string;
  hederaAccount?: string;
  deskRole?: string;
  skipCapacityCheck?: boolean;
}) {
  if (!b.skipCapacityCheck && agentCountForCapacity(userId) >= env.maxBots) {
    throw new UserError(`The team is full: the computer has room for ${env.maxBots} bots. Remove one to add another.`);
  }
  const id = newId('bot');
  const shape = SHAPES.includes(b.avatarShape as AvatarShape) ? b.avatarShape : hashPick(id, SHAPES.slice(0, 13));
  const color = COLORS.includes(b.avatarColor as AvatarColor) ? b.avatarColor : hashPick(id, COLORS.filter((c) => c !== 'black'));
  db.prepare(
    'INSERT INTO bots(id,user_id,name,label,description,instructions,avatar_shape,avatar_color,mode,is_primary,ens_subname,hedera_account,desk_role,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  ).run(
    id,
    userId,
    b.name.trim().slice(0, 60) || 'New Bot',
    b.label ?? '',
    b.description ?? '',
    b.instructions ?? '',
    shape,
    color,
    b.mode === 'teammate' ? 'teammate' : 'personal',
    b.isPrimary ? 1 : 0,
    normalizeSubname(b.ensSubname ?? ''),
    (b.hederaAccount ?? '').trim(),
    b.deskRole ?? '',
    now(),
    now(),
  );
  if (b.ensSubname || b.hederaAccount || b.deskRole) {
    try {
      patchBotIdentity(id, {
        ensSubname: b.ensSubname,
        hederaAccount: b.hederaAccount,
        deskRole: (b.deskRole ?? '') as DeskRole,
      }, false);
    } catch (e: any) {
      db.prepare('DELETE FROM bots WHERE id=?').run(id);
      throw new UserError(e.message ?? 'Could not save ENS / Hedera identity');
    }
  }
  if (assignEngine(id) === 'managed') provisionEngine(id);
  hub.emit(userId, { type: 'roster' });
  return getBot(id)!;
}
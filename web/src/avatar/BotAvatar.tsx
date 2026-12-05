import { useId } from 'react';
import type { AvatarColor, AvatarShape, Bot } from '@shared/types';
import { palette } from '../lib/colors';
import { Icon } from '../components/Icon';
import { SHAPES, type ShapeDef } from '@shared/avatar-shapes';

export function shapeDef(shape: AvatarShape | string): ShapeDef {
  return SHAPES[shape as AvatarShape] ?? SHAPES.blob;
}

/** Shapes offered in the Create New Bot picker (rows of 5/5/3). */
export const PICKER_SHAPES: AvatarShape[] = ['blob', 'cloud', 'square', 'sparkle', 'clover', 'heart', 'flower', 'teardrop', 'tablet', 'wedge', 'house', 'star', 'hex'];

interface Props {
  shape: AvatarShape | string;
  color: AvatarColor | string;
  /** Slot size in px. The body fills the slot; the ring draws just outside it. */
  size: number;
  star?: boolean;
  /** Selected-shape ring (white gap + gray outline following the silhouette). */
  ring?: boolean;
  className?: string;
  title?: string;
}

/** The part of the 100×100 drawing box that maps onto the slot. */
const VIEW = { x: 8, w: 84 };

function strokeFor(fill: string, color: AvatarColor | string): string {
  if (color === 'black') return 'rgba(255,255,255,0.2)';
  return `color-mix(in srgb, ${fill} 62%, #14171f)`;
}

/** Reference mascot eyes: tall white pills, no pupils. */
function PillEyes({ def, size }: { def: ShapeDef; size: number }) {
  if (size < 13) return null;
  const { y, dx, s } = def.eyes;
  const scale = size < 24 ? 0.82 : 1;
  const rx = 5.4 * s * scale;
  const ry = 11.2 * s * scale;
  return (
    <g>
      {[-1, 1].map((side) => (
        <ellipse key={side} cx={50 + side * dx} cy={y} rx={rx} ry={ry} fill="#FFFFFF" />
      ))}
    </g>
  );
}

export function BotAvatar({ shape, color, size, star, ring, className, title }: Props) {
  const def = shapeDef(shape);
  const pal = palette(color);
  const fill = pal.fill;
  const ink = color === 'black';
  const unit = VIEW.w / size;
  const gradId = useId().replace(/:/g, '');
  const stroke = strokeFor(fill, color);
  return (
    <span className={`bot-avatar ${className ?? ''}`} style={{ width: size, height: size }} title={title} role="img" aria-label={title}>
      <svg width={size} height={size} viewBox={`${VIEW.x} ${VIEW.x} ${VIEW.w} ${VIEW.w}`} style={{ position: 'absolute', inset: 0, overflow: 'visible' }} aria-hidden>
        <defs>
          <radialGradient id={gradId} cx="42%" cy="32%" r="72%">
            <stop offset="0" stopColor="#ffffff" stopOpacity={ink ? 0.2 : 0.42} />
            <stop offset="0.55" stopColor="#ffffff" stopOpacity={0.06} />
            <stop offset="1" stopColor="#ffffff" stopOpacity={0} />
          </radialGradient>
        </defs>
        {ring && <path d={def.d} fill="#1C1C1C3D" stroke="#1C1C1C3D" strokeWidth={unit * 2 * 3.4} strokeLinejoin="round" />}
        {ring && <path d={def.d} fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={unit * 2 * 2.4} strokeLinejoin="round" />}
        <path d={def.d} fill={fill} stroke={stroke} strokeWidth={2} strokeLinejoin="round" />
        <path d={def.d} fill={`url(#${gradId})`} stroke="none" />
        <PillEyes def={def} size={size} />
      </svg>
      {star && (
        <span className="bot-avatar__star" style={{ width: size * 0.2667, height: size * 0.2667 }}>
          <Icon name="star" size={size * 0.1333} color="#FFFFFF" />
        </span>
      )}
    </span>
  );
}

export function BotAvatarFor({ bot, size, star, className }: { bot: Pick<Bot, 'avatarShape' | 'avatarColor' | 'name'> & { isPrimary?: boolean }; size: number; star?: boolean; className?: string }) {
  return <BotAvatar shape={bot.avatarShape} color={bot.avatarColor} size={size} star={star} className={className} title={bot.name} />;
}
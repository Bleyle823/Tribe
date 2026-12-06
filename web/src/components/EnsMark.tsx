import type { MouseEvent, ReactNode } from 'react';
import { ensExplorerNameUrl } from '../lib/identityLinks';

/** Official ENS mark (blue). Source: ens-mark-Blue.svg */

const SRC = '/ens-mark-blue.svg';

export function EnsMark({
  size = 18,
  className,
  title = 'ENS',
}: {
  size?: number;
  className?: string;
  /** Accessible name when the mark labels ENS content; omit for decorative use. */
  title?: string;
}) {
  return (
    <span
      className={`ens-mark${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      role={title ? 'img' : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
    >
      <img src={SRC} alt="" width={size} height={size} decoding="async" draggable={false} />
    </span>
  );
}

export function EnsLabel({
  children,
  markSize = 16,
  className,
}: {
  children: ReactNode;
  markSize?: number;
  className?: string;
}) {
  return (
    <span className={`ens-label${className ? ` ${className}` : ''}`}>
      <EnsMark size={markSize} title="ENS" />
      <span>{children}</span>
    </span>
  );
}

export function EnsNameLink({
  name,
  className,
  markSize = 16,
  onClick,
}: {
  name: string;
  className?: string;
  markSize?: number;
  /** Optional handler; default opens ENS explorer in a new tab. */
  onClick?: (e: MouseEvent) => void;
}) {
  const href = ensExplorerNameUrl(name);
  return (
    <a
      className={`ens-name-link${className ? ` ${className}` : ''}`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={`View ${name} on ENS`}
      onClick={onClick}
    >
      <EnsMark size={markSize} title="ENS" />
      <span>{name}</span>
    </a>
  );
}
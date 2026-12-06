import type { AnchorHTMLAttributes, ReactNode } from 'react';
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
  href,
}: {
  children: ReactNode;
  markSize?: number;
  className?: string;
  /** Full ENS name — when set, label links to Sepolia ENS explorer. */
  href?: string;
}) {
  const inner = (
    <>
      <EnsMark size={markSize} title="ENS" />
      <span>{children}</span>
    </>
  );
  if (href?.includes('.')) {
    return (
      <a
        className={`ens-label ens-label--link${className ? ` ${className}` : ''}`}
        href={ensExplorerNameUrl(href)}
        target="_blank"
        rel="noopener noreferrer"
        title={`View ${href} on Sepolia`}
      >
        {inner}
      </a>
    );
  }
  return <span className={`ens-label${className ? ` ${className}` : ''}`}>{inner}</span>;
}

/** Clickable ENS name with mark (opens Sepolia ENS explorer). */
export function EnsNameLink({
  name,
  className,
  markSize = 14,
  ...rest
}: {
  name: string;
  markSize?: number;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'children'>) {
  if (!name.trim()) return null;
  return (
    <a
      className={`ens-name-link${className ? ` ${className}` : ''}`}
      href={ensExplorerNameUrl(name)}
      target="_blank"
      rel="noopener noreferrer"
      title={`View ${name} on ENS`}
      {...rest}
    >
      <EnsMark size={markSize} title="ENS" />
      <span>{name}</span>
    </a>
  );
}
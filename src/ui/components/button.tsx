import type { ComponentProps } from 'react';
import { AppLink } from '@/ui/components/app-link';
import { Tooltip } from '@/ui/components/tooltip';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';
type Look = { variant?: ButtonVariant; size?: ButtonSize };

// The class names of a button; links that look like buttons use it through ButtonLink.
function buttonClass({ variant = 'secondary', size = 'md' }: Look, ...extra: (string | undefined)[]) {
  return ['button', variant === 'secondary' ? undefined : `button-${variant}`, size === 'md' ? undefined : `button-${size}`, ...extra]
    .filter(Boolean).join(' ');
}

// `primary` marks the one main action of a view or form, `danger` destructive actions such as deleting.
export function Button({ variant, size, className, ...buttonProps }: ComponentProps<'button'> & Look) {
  return <button className={buttonClass({ variant, size }, className)} {...buttonProps} />;
}

// `fullLoad` is for addresses that must be loaded by the browser, such as a download.
type LinkLook = Look & { href: string; fullLoad?: boolean };

export function ButtonLink({ variant, size, className, fullLoad, ...linkProps }: ComponentProps<'a'> & LinkLook) {
  const Anchor = fullLoad ? 'a' : AppLink;
  return <Anchor className={buttonClass({ variant, size }, className)} {...linkProps} />;
}

// Square button with an SVG icon; the accessible name comes from `label` and the tooltip
// shows the same text on hover and keyboard focus.
export function IconButton({ label, variant, size, className, children, ...buttonProps }: ComponentProps<'button'> & Look & { label: string }) {
  return (
    <Tooltip label={label}>
      <button className={buttonClass({ variant, size }, 'icon-button', className)} type="button" aria-label={label} {...buttonProps}>
        {children}
      </button>
    </Tooltip>
  );
}

// The same for a link, e.g. to an editor page.
export function IconLink({ label, variant, size, className, fullLoad, children, ...linkProps }: ComponentProps<'a'> & LinkLook & { label: string }) {
  const Anchor = fullLoad ? 'a' : AppLink;
  return (
    <Tooltip label={label}>
      <Anchor className={buttonClass({ variant, size }, 'icon-button', className)} aria-label={label} {...linkProps}>
        {children}
      </Anchor>
    </Tooltip>
  );
}

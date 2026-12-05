import type { MouseEvent, ReactNode } from 'react';

// One entry of a list with detail: the whole row is a link, `leading` an avatar or icon tile, `trailing` tags.
export function ListRow({ href, onClick, current, leading, title, meta, trailing, muted }: {
  href: string;
  onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
  current: boolean;
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  muted?: boolean;
}) {
  return (
    <li>
      <a className={muted ? 'list-row list-row-muted' : 'list-row'} href={href} onClick={onClick}
        aria-current={current ? 'true' : undefined}>
        {leading}
        <span className="list-row-main">
          <span className="list-row-title">{title}</span>
          {meta && <span className="list-row-meta">{meta}</span>}
        </span>
        {trailing && <span className="list-row-trailing">{trailing}</span>}
      </a>
    </li>
  );
}

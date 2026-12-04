import { AppLink } from './app-link';

// Views with their own addresses that look like tabs. They are links, so they keep the normal tab order and
// mark the current view with aria-current.
export function TabLinks({ label, links, current }: {
  label: string;
  links: readonly { key: string; href: string; label: string }[];
  current: string;
}) {
  return (
    <nav className="tab-links" aria-label={label}>
      <ul className="tab-list">
        {links.map((link) => (
          <li key={link.key}>
            <AppLink className="tab" href={link.href} aria-current={link.key === current ? 'page' : undefined}>{link.label}</AppLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

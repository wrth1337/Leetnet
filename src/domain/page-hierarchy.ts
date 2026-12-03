// Pages form exactly one level: a page is either top-level or the subpage of a top-level page.
export type ParentCheck = 'ok' | 'self' | 'missing' | 'parent-is-subpage' | 'has-subpages';

export function checkParent({ pageId, parent, hasSubpages }: {
  // null for a page that is not saved yet.
  pageId: string | null;
  // The chosen parent as stored, or null if no page has that id.
  parent: { id: string; parentId: string | null } | null;
  hasSubpages: boolean;
}): ParentCheck {
  if (!parent) return 'missing';
  if (parent.id === pageId) return 'self';
  if (parent.parentId !== null) return 'parent-is-subpage';
  return hasSubpages ? 'has-subpages' : 'ok';
}

type HierarchyPage = { id: string; parentId: string | null; position: number; inNavigation: boolean };

// Which neighbours a page can swap places with: menu entries among themselves, subpages within their parent.
export type Placed<T> = T & { canMoveUp: boolean; canMoveDown: boolean };
export type PageNode<T> = Placed<T> & { subpages: Placed<T>[] };

const byPosition = (a: HierarchyPage, b: HierarchyPage) => a.position - b.position || Number(a.id) - Number(b.id);

function placeGroup<T>(group: T[]): Placed<T>[] {
  return group.map((page, index) => ({ ...page, canMoveUp: index > 0, canMoveDown: index < group.length - 1 }));
}

// Menu entries come first in menu order; the other top-level pages keep the order they were passed in.
export function arrangePages<T extends HierarchyPage>(pages: readonly T[]): PageNode<T>[] {
  const topLevel = pages.filter((page) => page.parentId === null);
  const topLevelIds = new Set(topLevel.map((page) => page.id));
  const subpagesOf = (id: string) => placeGroup(pages.filter((page) => page.parentId === id).sort(byPosition));
  const entries = placeGroup(topLevel.filter((page) => page.inNavigation).sort(byPosition));
  const others = topLevel.filter((page) => !page.inNavigation).map((page) => ({ ...page, canMoveUp: false, canMoveDown: false }));
  // A page whose parent is not part of the list stays visible as a top-level row.
  const orphans = pages.filter((page) => page.parentId !== null && !topLevelIds.has(page.parentId))
    .map((page) => ({ ...page, canMoveUp: false, canMoveDown: false }));
  return [...entries, ...others, ...orphans].map((page) => ({ ...page, subpages: subpagesOf(page.id) }));
}

export type MenuEntry = { id: string; title: string; children?: { id: string; title: string }[] };

// The menu shows only entries; an entry with subpages becomes a dropdown with the page itself first.
export function menuEntries(pages: readonly (HierarchyPage & { title: string })[]): MenuEntry[] {
  return arrangePages(pages).filter((page) => page.parentId === null && page.inNavigation).map(({ id, title, subpages }) => (
    subpages.length === 0
      ? { id, title }
      : { id, title, children: [{ id, title }, ...subpages.map((child) => ({ id: child.id, title: child.title }))] }
  ));
}

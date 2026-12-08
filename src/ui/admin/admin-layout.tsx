import type { ReactNode } from 'react';

// The main region of an admin view; its head is admin-header.tsx and the navigation between the views is part
// of the sidebar (components/app-sidebar.tsx). A `split` view fills the window and scrolls per column.
export function AdminLayout({ split, children }: { split?: boolean; children: ReactNode }) {
  return (
    <main className={split ? 'admin-main admin-main-split' : 'admin-main'} id="start" tabIndex={-1}>
      {children}
    </main>
  );
}

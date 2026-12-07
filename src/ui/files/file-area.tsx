'use client';

import type { ReactNode } from 'react';
import { refuseDrop } from './drop-target';

export function FileArea({ children }: { children: ReactNode }) {
  return (
    <main className="files" id="start" tabIndex={-1} aria-labelledby="files-title"
      onDragEnter={refuseDrop} onDragOver={refuseDrop}>
      {children}
    </main>
  );
}

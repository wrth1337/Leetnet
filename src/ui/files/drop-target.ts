'use client';

// Dropping files onto a category. Only a target with upload right takes them; the rest of the file area
// refuses them (see refuseDrop), so the browser does not open a file and leave the page instead.
import { useState, type DragEvent } from 'react';
import type { VisibleCategory } from '@/domain/file-catalog';
import { rejectFolder, startUploads } from './uploads';

// "Files" is the browser's name for the type of dragged files, not text.
// eslint-disable-next-line leetnet/no-untranslated-text -- DataTransfer type name
export const carriesFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

export function useDropTarget(category: VisibleCategory | undefined) {
  const [dropping, setDropping] = useState(false);
  if (category?.access !== 'upload') return { dropping: false, handlers: {} };
  function accept(event: DragEvent) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDropping(true);
  }
  return {
    dropping,
    handlers: {
      onDragEnter: accept,
      onDragOver: accept,
      onDragLeave(event: DragEvent) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      },
      onDrop(event: DragEvent) {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setDropping(false);
        const files: File[] = [];
        // The entries are only readable while the event is handled.
        for (const item of Array.from(event.dataTransfer.items)) {
          if (item.kind !== 'file') continue;
          const file = item.getAsFile();
          const entry = item.webkitGetAsEntry?.();
          if (entry?.isDirectory) rejectFolder(category!, entry.name);
          else if (file) files.push(file);
        }
        startUploads(category!, files);
      },
    },
  };
}

// For the whole file area: a place that is no target does not take files at all.
export function refuseDrop(event: DragEvent) {
  if (event.defaultPrevented || !carriesFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'none';
}

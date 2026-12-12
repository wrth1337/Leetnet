'use client';

// Loads the code of a dialog with its first opening. It stays mounted afterwards, so closing works as before.
import dynamic from 'next/dynamic';
import { useState, type ComponentType } from 'react';

export function lazyDialog<P extends object>(load: () => Promise<ComponentType<P>>, isOpen: (props: P) => boolean) {
  const Loaded = dynamic(load);
  return function LazyDialog(props: P) {
    const [wanted, setWanted] = useState(false);
    if (!wanted && isOpen(props)) setWanted(true);
    return wanted ? <Loaded {...props} /> : null;
  };
}

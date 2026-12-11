'use client';

// Which areas are switched on, for the client components that show a way into another area.
// The server checks every entry itself; this only decides what is offered.
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { enabledFeatures, isPartActive, type FeatureKey, type FeaturePartKey } from '@/domain/features';

const Features = createContext<ReadonlySet<FeatureKey>>(enabledFeatures([]));

// The root layout provides them and renders again when an admin switches an area (realtime/feature-refresh.tsx).
export function FeaturesProvider({ enabled, children }: { enabled: readonly FeatureKey[]; children: ReactNode }) {
  const set = useMemo(() => new Set(enabled), [enabled]);
  return <Features value={set}>{children}</Features>;
}

export const useFeatures = () => useContext(Features);

export const usePart = (part: FeaturePartKey) => isPartActive(part, useFeatures());

// The areas an admin can switch off, in the order of the sidebar. Every new area of this kind adds
// itself here, names and describes itself in both languages in the text module `features`, and asks
// `isFeatureEnabled` (src/server/features.ts) at its pages, HTTP and Socket.IO entries.
// Sign-in, accounts, profiles, groups and permissions, the admin area, "My account" and the home page
// are always on.
export const features = [
  { key: 'chat' },
  { key: 'files' },
  { key: 'announcements' },
  { key: 'schedule' },
  { key: 'tournaments' },
  { key: 'pages' },
  { key: 'presence' },
  { key: 'mentions' },
  { key: 'reactions' },
  { key: 'polls' },
  { key: 'screen' },
] as const;

export type FeatureKey = (typeof features)[number]['key'];

export function isFeatureKey(value: unknown): value is FeatureKey {
  return features.some((feature) => feature.key === value);
}

// Only switched-off areas are stored, so a new one starts switched on. Keys that no longer exist are ignored.
export function enabledFeatures(disabledKeys: readonly string[]): ReadonlySet<FeatureKey> {
  return new Set(features.map(({ key }) => key).filter((key) => !disabledKeys.includes(key)));
}

// Parts that connect areas, or serve several. No area requires another one to be switched on.
const featureParts = [
  { key: 'tournament-times', needs: { all: ['schedule', 'tournaments'] } },
  { key: 'file-cards', needs: { all: ['chat', 'files'] } },
  // The bell disappears once nothing is left that notifies.
  { key: 'notifications', needs: { any: ['chat', 'announcements', 'tournaments'] } },
] as const satisfies readonly { key: string; needs: { all: readonly FeatureKey[] } | { any: readonly FeatureKey[] } }[];

export type FeaturePartKey = (typeof featureParts)[number]['key'];

export function isPartActive(partKey: FeaturePartKey, enabled: ReadonlySet<FeatureKey>): boolean {
  const { needs } = featureParts.find((part) => part.key === partKey)!;
  return 'all' in needs
    ? needs.all.every((key) => enabled.has(key))
    : needs.any.some((key) => enabled.has(key));
}

// The parts that are there now and disappear when this area is switched off.
export function partsLostBy(feature: FeatureKey, enabled: ReadonlySet<FeatureKey>) {
  const without = new Set(enabled);
  without.delete(feature);
  return featureParts.filter(({ key }) => isPartActive(key, enabled) && !isPartActive(key, without));
}

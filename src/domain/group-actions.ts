// Global actions that the Orga can grant to groups. Each feature adds its own keys.
export const grantableActions = [
  {
    key: 'pages.publish',
    label: 'Seiten veröffentlichen',
    description: 'Seiten verfassen und die eigenen Seiten bearbeiten.',
  },
  {
    key: 'announcements.publish',
    label: 'Ankündigungen veröffentlichen',
    description: 'Ankündigungen anlegen, bearbeiten und von der Startseite nehmen.',
  },
] as const;

export function isGrantableAction(key: unknown): key is (typeof grantableActions)[number]['key'] {
  return grantableActions.some((action) => action.key === key);
}

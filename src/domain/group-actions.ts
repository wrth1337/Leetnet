// Global actions that the Orga can grant to groups. Each feature adds its own keys and names itself: while it is
// switched off, its grants are kept but cannot be changed. The text module `admin` holds its label and description.
export const grantableActions = [
  {
    key: 'pages.publish',
    feature: 'pages',
  },
  {
    key: 'announcements.publish',
    feature: 'announcements',
  },
  {
    key: 'schedule.manage',
    feature: 'schedule',
  },
  {
    key: 'tournaments.manage',
    feature: 'tournaments',
  },
  {
    key: 'screen.view',
    feature: 'screen',
  },
] as const;

export const featureOfAction = (key: (typeof grantableActions)[number]['key']) =>
  grantableActions.find((action) => action.key === key)!.feature;

export function isGrantableAction(key: unknown): key is (typeof grantableActions)[number]['key'] {
  return grantableActions.some((action) => action.key === key);
}

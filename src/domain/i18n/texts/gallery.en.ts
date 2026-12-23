import type { gallery as source } from './gallery.de';

export const gallery: typeof source = {
  // Sample people; the initials belong to the names.
  samples: { benno: 'Benno Winter', bennoInitials: 'BW', tina: 'Tina Teilnehmer', tinaInitials: 'TT', paul: 'Paul Pixel', paulInitials: 'PP', otherInitials: 'ZZ' },
  buttons: {
    title: 'Buttons',
    primary: 'Primary', secondary: 'Secondary', ghost: 'Ghost', delete: 'Delete', disabled: 'Disabled', pressed: 'Pressed',
    focus: 'With focus', small: 'Small', standard: 'Standard', large: 'Large', edit: 'Edit', remove: 'Remove', locked: 'Locked',
  },
  fields: {
    title: 'Fields and choices',
    roles: { none: 'No access', read: 'Read', write: 'Write' },
    name: 'Name', nameValue: 'Benno', nameHelp: 'This is how you appear in the chat.',
    room: 'Room (optional)', roomPlaceholder: 'e.g. Tournament',
    nickname: 'Nickname', nicknameValue: 'Admin', nicknameError: 'This nickname is taken.',
    locked: 'Locked', lockedValue: "Can't be changed",
    access: 'Access',
    notifications: 'Notifications',
    view: 'View', write: 'Write', preview: 'Preview',
    checked: 'Checked', free: 'Empty', focus: 'With focus', lockedOn: 'Locked on', lockedOff: 'Locked off',
    chosen: 'Chosen', otherChoice: 'Other choice',
  },
  chips: {
    title: 'Chips, badges, status and avatars',
    groups: 'Groups', organisation: 'Organisers', tournament: 'Tournament', admins: 'Admins', kitchen: 'Kitchen',
    removeFromKitchen: 'Remove from Kitchen',
    status: 'Status', all: 'All', active: 'Active',
    neutral: 'Neutral', withdrawn: 'Withdrawn', blocked: 'Blocked',
    connected: 'Connected', interrupted: 'Interrupted', signedOut: 'Signed out', unknown: 'Unknown',
    suggestions: 'Suggestions after @', mentions: 'Mentions in a text', mentionText: 'Hello', mentionOwnText: 'and', reactions: 'Reactions to a message', repeatable: 'Answer list of a poll', repeatableOption: (number) => `Answer ${number}`, repeatableRemove: (number) => `Remove answer ${number}`, repeatableAdd: 'Add answer', repeatableSample: ['Noodles', 'Salad'],
  },
  tables: {
    title: 'Table, list and detail panel',
    room: 'Room', members: 'Members', actions: 'Actions', general: 'General', rename: 'Rename', delete: 'Delete',
    people: 'People',
    admin: 'Admin', member: 'Member', guest: 'Guest',
    nickname: 'Nickname', groups: 'Groups', groupsOf: "Tina's groups", tournament: 'Tournament',
    resetPassword: 'Reset password', deleteAccount: 'Delete account',
  },
  tabs: {
    title: 'Tabs and menu',
    rights: 'Permissions', overview: 'Overview', groups: 'Groups',
    overviewText: 'All groups and their permissions.', groupsText: 'Members and grants.',
    views: 'Views', menu: 'Menu', myAccount: 'My account', signOut: 'Sign out',
  },
  messages: {
    title: 'Notices, toast and dialog',
    saved: 'Saved.', saveFailed: "The change couldn't be saved.", noAccounts: 'No accounts found.',
    uploaded: 'File uploaded.', uploadFailed: 'Upload failed.',
    deleteTitle: 'Delete account “LKoch”', deleteText: 'The account is removed for good.', deleteFailed: 'Deleting failed.',
    cancel: 'Cancel', deleteConfirm: 'Delete for good',
    openDialog: 'Open dialog', showToast: 'Show toast',
    dialogTitle: 'Really continue?', dialogText: 'Nothing is changed.',
  },
  header: {
    title: 'View header and cards',
    admin: 'Administration', pages: 'Pages', editPage: 'Edit page', active: 'Active', edit: 'Edit',
    meta: 'Last changed on 3 May · Author: BWinter',
    security: 'Security', newPassword: 'New password', changePassword: 'Change password',
  },
  home: {
    title: 'Home page cards',
    running: 'Trackmania · Retro corner', runningDetail: 'Foyer and side room · until 17:00', startsIn: 'in 42 min',
    next: 'Barbecue', place: 'Yard', announcement: 'Pizza orders until 6 pm', excerpt: 'Order slips are at the counter.',
    published: '25 min ago', group: 'Only staff',
  },
  empty: {
    title: 'Empty states and loading placeholders',
    upload: 'Upload', noFiles: 'No files in “Patches” yet.', forbidden: "You don't have permission for this.",
    retry: 'Try again', loadFailed: 'Loading failed.',
    allRead: 'All read', allReadText: 'New direct messages and announcements appear here.',
  },
};

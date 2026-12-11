import type { login as source } from './login.de';

export const login: typeof source = {
  title: 'Sign in',
  nickname: 'Nickname',
  password: 'Password',
  submit: 'Sign in',
  unavailable: 'Signing in is not possible right now. Try again.',
  invalidCredentials: 'Wrong nickname or password.',
  throttled: (minutes) => `Too many failed attempts. Wait up to ${minutes} minutes, then try again.`,
  required: 'Sign in to continue.',
  welcomeEyebrow: 'Welcome to the LAN',
  welcomeHeading: 'Your portal for the LAN party.',
  welcomeCopy: (partyName) => `${partyName} brings together everything you need for your LAN party.`,
  welcomeWithoutName: 'The LAN name is not available right now.',
};

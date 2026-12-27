import type { https as de } from './https.de';

export const https: typeof de = {
  title: 'HTTPS certificate',
  signInLink: 'Browser warning? Set up the certificate',
  warning: {
    title: 'The browser warning',
    text: 'This page is encrypted, but the server of the LAN party created its certificate itself. That is why your browser warns you the first time. Confirming once is enough: in Chrome and Edge “Advanced” and “Proceed to …”, in Firefox “Advanced” and “Accept the Risk and Continue”, in Safari “Show Details” and “visit this website”.',
  },
  certificate: {
    title: 'Without the warning: install the root certificate',
    text: 'This is voluntary. Install the certificate only if you trust the organisers, and remove it after the party. It is valid for addresses in the local network and for this server only. To be sure, compare the fingerprint shown while installing with the one the organisers see with “leetnet status”.',
    download: 'Download root certificate',
  },
  devices: [
    {
      name: 'Windows (Chrome, Edge)',
      steps: [
        'Open the downloaded file and choose “Install Certificate”.',
        '“Current User”, then “Place all certificates in the following store”.',
        'Select “Trusted Root Certification Authorities”, finish and confirm the question.',
        'Restart the browser.',
      ],
    },
    {
      name: 'macOS',
      steps: [
        'Open the file, it appears in Keychain Access.',
        'Double-click the certificate “Leetnet …” and expand “Trust”.',
        'Set “When using this certificate” to “Always Trust” and restart the browser.',
      ],
    },
    {
      name: 'Android',
      steps: [
        'Download the file.',
        'Search the settings for “CA certificate” (usually under Security, “Encryption & credentials”).',
        'Install a “CA certificate” and choose the file.',
      ],
    },
    {
      name: 'iPhone and iPad',
      steps: [
        'Download the file in Safari and allow the profile download.',
        'Open “Profile Downloaded” in Settings and install it.',
        'Under “General”, “About”, “Certificate Trust Settings”, turn on full trust for the certificate.',
      ],
    },
    {
      name: 'Linux (Chrome, Chromium)',
      steps: [
        'Open chrome://certificate-manager.',
        'Under your own certificates, import the file as a trusted certificate.',
        'Restart the browser.',
      ],
    },
    {
      name: 'Firefox',
      steps: [
        'Settings, “Privacy & Security”, “View Certificates”.',
        'On the tab “Authorities”, import the file.',
        'Tick “Trust this CA to identify websites”.',
      ],
    },
  ],
};

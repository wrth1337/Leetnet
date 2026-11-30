// Die Regeln folgen aufgelösten Importen, auch über das Alias @/ und Re-Exports.
const serverLibraries = 'node_modules/(?:pg|postgres|socket\\.io|server-only)(?:/|$)';
const frameworks = 'node_modules/(?:next|react|react-dom|socket\\.io-client)(?:/|$)';

module.exports = {
  forbidden: [
    {
      name: 'keine-importzyklen',
      severity: 'error',
      from: { path: '^src/' },
      to: { circular: true },
    },
    {
      name: 'ui-ohne-serverzugriff',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: { path: `^src/(?:app|server)/|${serverLibraries}`, reachable: true },
    },
    {
      name: 'fachregeln-bleiben-unabhaengig',
      severity: 'error',
      from: { path: '^src/domain/' },
      to: { path: `^src/(?:app|ui|server)/|${frameworks}|${serverLibraries}`, reachable: true },
    },
    {
      name: 'server-ohne-oberflaeche',
      severity: 'error',
      from: { path: '^src/server/' },
      to: { path: '^src/(?:app|ui)/', reachable: true },
    },
    {
      name: 'node-module-bleiben-serverseitig',
      severity: 'error',
      from: { path: '^src/(?:ui|domain)/' },
      to: { dependencyTypes: ['core'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
  },
};

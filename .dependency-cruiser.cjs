// Rules follow resolved imports, including the @/ alias and re-exports.
const serverLibraries = 'node_modules/(?:pg|postgres|socket\\.io|server-only)(?:/|$)';
const frameworks = 'node_modules/(?:next|react|react-dom|socket\\.io-client)(?:/|$)';

module.exports = {
  forbidden: [
    {
      name: 'no-import-cycles',
      severity: 'error',
      from: { path: '^src/' },
      to: { circular: true },
    },
    {
      name: 'no-server-access-from-ui',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: { path: `^src/(?:app|server)/|${serverLibraries}`, reachable: true },
    },
    {
      name: 'domain-stays-independent',
      severity: 'error',
      from: { path: '^src/domain/' },
      to: { path: `^src/(?:app|ui|server)/|${frameworks}|${serverLibraries}`, reachable: true },
    },
    {
      name: 'no-ui-access-from-server',
      severity: 'error',
      from: { path: '^src/server/' },
      to: { path: '^src/(?:app|ui)/', reachable: true },
    },
    {
      name: 'node-builtins-stay-server-side',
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

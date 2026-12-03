// Bundles the server entry (Next.js and Socket.IO in one process) to build/server.mjs.
// Packages stay external and are loaded from node_modules at runtime.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/server/main.ts'],
  outfile: 'build/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  packages: 'external',
  tsconfig: 'tsconfig.json',
  logLevel: 'warning',
  // "server-only" only guards the bundles of Next.js and throws everywhere else.
  plugins: [{
    name: 'server-only',
    setup(bundle) {
      bundle.onResolve({ filter: /^server-only$/ }, () => ({ path: 'server-only', namespace: 'empty' }));
      bundle.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '' }));
    },
  }],
});

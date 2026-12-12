// Bundles the server entry (Next.js and Socket.IO in one process) to build/server.mjs.
// Packages stay external and are loaded from node_modules at runtime.
// The initialization of a new installation is bundled the same way and runs from the same image.
import { build } from 'esbuild';

const entries = { server: 'src/server/main.ts', initialize: 'src/server/installation/cli.ts' };
for (const [name, entry] of Object.entries(entries)) await build({
  entryPoints: [entry],
  outfile: `build/${name}.mjs`,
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

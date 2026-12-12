// Dead-code rule: unused files, exports, types and dependencies come from knip (knip.json); unused CSS classes,
// design tokens, text keys and scripts are found here. A name counts as used when it appears as a word anywhere
// else in the sources, so dynamic composition (`button-${variant}`) is covered by naming the parts in code.
import { error, log } from 'node:console';
import { globSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const read = (file) => readFileSync(file, 'utf8');
const sources = (pattern) => globSync(pattern).map((file) => ({ file, text: read(file) }));
const problems = [];

const knip = spawnSync('npx', ['knip', '--no-progress', '--no-config-hints'], { encoding: 'utf8' });
if (knip.status !== 0) problems.push(`knip reports unused code:\n${knip.stdout}${knip.stderr.split('\n').filter((line) => !line.startsWith('npm warn')).join('\n')}`);

const code = sources('{src,tests,scripts}/**/*.{ts,tsx,mjs,js,sh}').filter((entry) => !entry.file.includes('/i18n/texts/') && entry.file !== 'scripts/check-deadcode.mjs').map((entry) => entry.text).join('\n');
const styles = sources('src/**/*.css');
const stylesText = styles.map((entry) => entry.text).join('\n');
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordIn = (text, name) => new RegExp(`(?<![\\w-])${escape(name)}(?![\\w-])`).test(text);
// Class names written in code: whole words and the static part of a template such as `button-${variant}`.
const fragments = new Set([...code.matchAll(/[\w-]+(?=\$\{)/g)].map((match) => match[0]));
const classUsedInCode = (name) => wordIn(code, name) || [...fragments].some((fragment) => fragment.length > 2 && name.startsWith(fragment));

// CSS classes that no selector's owner mentions in code or markup.
const unusedClasses = new Set();
for (const { file, text } of styles) {
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}'); // keep selectors only
  for (const match of bare.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
    const name = match[1];
    if (/^\d/.test(name) || classUsedInCode(name)) continue;
    unusedClasses.add(`${file}: .${name}`);
  }
}
if (unusedClasses.size) problems.push(`CSS classes never used in code:\n  ${[...unusedClasses].sort().join('\n  ')}`);

// Design tokens (custom properties) that are never read.
const unusedTokens = new Set();
for (const { file, text } of styles) {
  for (const match of text.matchAll(/(--[\w-]+)\s*:/g)) {
    const name = match[1];
    const reads = [...stylesText.matchAll(new RegExp(`var\\(\\s*${escape(name)}(?![\\w-])`, 'g'))].length;
    if (!reads && !wordIn(code, name) && !name.startsWith('--breakpoint-')) unusedTokens.add(`${file}: ${name}`);
  }
}
if (unusedTokens.size) problems.push(`Design tokens never read:\n  ${[...unusedTokens].sort().join('\n  ')}`);

// Text keys of the German modules that no code reads.
const textFiles = globSync('src/domain/i18n/texts/*.de.ts');
const nonText = sources('{src,tests,scripts}/**/*.{ts,tsx,mjs}').filter((entry) => !entry.file.includes('/i18n/texts/')).map((entry) => entry.text).join('\n');
const unusedKeys = new Set();
for (const file of textFiles) {
  for (const match of read(file).matchAll(/^\s*([A-Za-z_]\w*)\s*[:(]/gm)) {
    if (!new RegExp(`['"]${match[1]}['"]`).test(nonText) && !new RegExp(`(?:\\.|\\?\\.|\\[['"])${match[1]}(?![\\w])`).test(nonText) && !new RegExp(`\\{[^}]*\\b${match[1]}\\b[^}]*\\}\\s*=`).test(nonText)) unusedKeys.add(`${file}: ${match[1]}`);
  }
}
if (unusedKeys.size) problems.push(`Text keys never read:\n  ${[...unusedKeys].sort().join('\n  ')}`);

// Scripts in package.json and files in scripts/ that nothing refers to.
const manifest = JSON.parse(read('package.json'));
const references = [read('package.json'), ...['Dockerfile', 'Dockerfile.migrate', 'compose.yaml', 'compose.build.yaml', 'compose.local.yaml', 'release/leetnet', '.github/workflows/release.yml'].map(read), code, ...sources('{docs,.claude}/**/*.md').map((entry) => entry.text), read('README.md'), read('AGENTS.md'), read('CLAUDE.md')].join('\n');
const unusedScripts = [];
for (const file of globSync('scripts/*')) {
  if (file !== 'scripts/check-deadcode.mjs' && !references.includes(file)) unusedScripts.push(file);
}
if (manifest.scripts) for (const name of Object.keys(manifest.scripts)) {
  if (!['dev', 'build', 'start'].includes(name) && !wordIn(references.replace(/"[\w:-]+": "/g, ''), `npm run ${name}`) && !wordIn(Object.values(manifest.scripts).join('\n'), name)) unusedScripts.push(`package.json: ${name}`);
}
if (unusedScripts.length) problems.push(`Scripts nothing refers to:\n  ${[...new Set(unusedScripts)].join('\n  ')}`);

if (problems.length) {
  error(problems.join('\n\n'));
  process.exitCode = 1;
} else {
  log('No dead code found.');
}

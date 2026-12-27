// Which tests a change needs (`npm run test:affected`, docs/development.md). Pure functions: scripts/test-affected.mjs
// reads Git, the import graph and tests/affected.json and passes them in.

const suites = ['unit', 'integration', 'browser', 'system'];
const testFile = /^tests\/(unit|integration|browser|system)\/.+\.test\.(?:ts|tsx|js|mjs|cjs)$/;
const textModule = /^src\/domain\/i18n\/texts\/(\w+)\.(?:de|en)\.ts$/;
// Every text of the interface passes through these, so an import of them says nothing about which view changed.
const textHub = /^src\/domain\/i18n\/(?:texts\/|texts(?:-\w+)?\.ts$)/;
const code = /\.(?:ts|tsx|mjs|cjs|js)$/;

// `**/` and `**` cross directories, `*` stays within one. Everything else is literal, also the brackets of routes.
function globToRegExp(glob) {
  const source = glob.split(/(\*\*\/|\*\*|\*)/).map((part) => {
    if (part === '**/') return '(?:.*/)?';
    if (part === '**') return '.*';
    if (part === '*') return '[^/]*';
    return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }).join('');
  return new RegExp(`^${source}$`);
}
const matches = (globs, path) => globs.some((glob) => globToRegExp(glob).test(path));
const testsOf = (suite, name, files) => files.filter((file) => file.startsWith(`tests/${suite}/`) && globToRegExp(`tests/${suite}/**/${name}.test.*`).test(file));

// The changed keys of a text module, read from the changed lines of its diff.
export function changedTextKeys(diff) {
  const keys = new Set();
  for (const line of diff.split('\n')) {
    if (!/^[+-](?![+-]{2})/.test(line)) continue;
    for (const match of line.slice(1).matchAll(/(?:^|[{,])\s*([A-Za-z_]\w*)\s*[:(]/g)) keys.add(match[1]);
  }
  return [...keys];
}

// The source files that show changed texts of the module `name`: those that name it and one of the keys, themselves or
// in a file they import (a view hands its texts on to its parts). Without a hit, every file that names the module.
export function textConsumers(name, keys, sources, graph) {
  // Read from the texts of a language: `useTexts().chat`, `allTexts.chat`, `Texts['chat']`, `const { chat } = useTexts()`.
  const names = new RegExp(`(?:\\)|\\b\\w*[tT]exts|\\bt)\\.${name}\\b|Texts\\[['"]${name}['"]\\]|\\{[^{}]*\\b${name}\\b[^{}]*\\}\\s*=\\s*(?:useTexts|textsFor|texts)\\b`);
  const readers = [...sources].filter(([file, text]) => !textHub.test(file) && names.test(text)).map(([file]) => file);
  // A key counts as used with `.key` or as a string, as in scripts/check-deadcode.mjs.
  const words = keys.map((key) => new RegExp(`\\.${key}\\b|['"\`]${key}['"\`]`));
  const uses = (file) => words.some((word) => word.test(sources.get(file) ?? ''));
  const narrowed = readers.filter((file) => uses(file) || (graph.get(file) ?? []).some((used) => !textHub.test(used) && uses(used)));
  return narrowed.length ? narrowed : readers;
}

// The file and everything that imports it, directly or through others.
function importersOf(file, importers) {
  const seen = new Set([file]);
  for (const current of seen) {
    for (const importer of importers.get(current) ?? []) if (!textHub.test(importer)) seen.add(importer);
  }
  return [...seen];
}

// changes: [{ path, deleted }]. graph: Map of a file to the files it imports. tests: every test file.
// consumersOf(path) returns the source files that show the changed texts of a text module.
export function selectTests({ changes, graph, tests, config, consumersOf, dependenciesChanged = false }) {
  const selected = Object.fromEntries(suites.map((suite) => [suite, new Set()]));
  const full = new Map();
  const runAll = (suite, reason) => {
    if (!full.has(suite)) full.set(suite, reason);
  };
  const everything = (reason) => ['unit', 'integration', 'browser'].forEach((suite) => runAll(suite, reason));
  const add = (file) => {
    const suite = testFile.exec(file)?.[1];
    if (suite && tests.includes(file)) selected[suite].add(file);
  };

  const importers = new Map();
  for (const [file, used] of graph) {
    for (const target of used) {
      if (!importers.has(target)) importers.set(target, []);
      importers.get(target).push(file);
    }
  }

  // Follows one file to the tests that import it and to the areas of its importers. False if it reaches neither.
  const follow = (path) => {
    const reached = code.test(path) ? importersOf(path, importers) : [path];
    const direct = reached.filter((file) => testFile.test(file));
    direct.forEach(add);
    let inArea = false;
    for (const area of Object.values(config.areas)) {
      // Tests and their data import source files too: of them, only the changed file itself belongs to an area.
      if (!reached.some((file) => (file === path || !file.startsWith('tests/')) && matches(area.sources, file))) continue;
      inArea = true;
      for (const suite of ['integration', 'browser']) {
        for (const name of area[suite] ?? []) testsOf(suite, name, tests).forEach(add);
      }
    }
    // A source file that no view shows can still change what the server does.
    return path.startsWith('src/') ? inArea : inArea || direct.length > 0;
  };

  for (const { path, deleted = false } of changes) {
    const system = matches(config.system, path);
    if (system) runAll('system', path);
    if (matches(config.everything, path) || (path === 'package.json' && dependenciesChanged)) everything(path);
    if (path === 'package.json') continue;
    if (path.endsWith('.md')) add('tests/unit/docs-links.test.ts');
    if (testFile.test(path)) {
      add(path);
    } else if (textModule.test(path)) {
      add('tests/unit/i18n.test.ts');
      // A consumer outside every view (the socket server) is covered by the others.
      const consumers = consumersOf(path);
      if (!consumers.map(follow).includes(true) && consumers.length) everything(`${path}, shown only outside the views`);
    } else if (!follow(path) && !system && !deleted && !matches(config.ignore, path) && !matches(config.everything, path)) {
      everything(`${path} is in no area of tests/affected.json`);
    }
  }

  return suites
    .map((suite) => ({ suite, all: full.get(suite) ?? null, files: [...selected[suite]].sort() }))
    .filter(({ all, files }) => all !== null || files.length > 0);
}

// Gaps of tests/affected.json: every app file and every integration and browser test belongs to an area, and no pattern
// points to nothing.
export function mappingProblems(config, files) {
  const tests = files.filter((file) => testFile.test(file));
  const areas = Object.entries(config.areas);
  const problems = [];
  for (const file of files.filter((path) => path.startsWith('src/app/') && code.test(path))) {
    if (!areas.some(([, area]) => matches(area.sources, file))) problems.push(`${file} is in no area`);
  }
  const listed = new Set(areas.flatMap(([, area]) => ['integration', 'browser'].flatMap((suite) => (area[suite] ?? []).flatMap((name) => testsOf(suite, name, tests)))));
  for (const file of tests.filter((path) => /^tests\/(integration|browser)\//.test(path))) {
    if (!listed.has(file)) problems.push(`${file} is in no area`);
  }
  for (const [name, area] of areas) {
    for (const glob of area.sources) {
      if (!files.some((file) => matches([glob], file))) problems.push(`Area ${name}: no file matches ${glob}`);
    }
    for (const suite of ['integration', 'browser']) {
      for (const pattern of area[suite] ?? []) {
        if (testsOf(suite, pattern, tests).length === 0) problems.push(`Area ${name}: no ${suite} test matches ${pattern}`);
      }
    }
  }
  return problems;
}

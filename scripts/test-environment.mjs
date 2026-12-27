// Shared environment for one test run: a PostgreSQL container with a migrated and
// initialized template database, and one cached production build of the app.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, utimesSync } from 'node:fs';
import { join, relative } from 'node:path';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { URL } from 'node:url';

const RUN_PREFIX = 'leetnet-test-run-';
const BUILD_INPUTS = ['package.json', 'package-lock.json', 'next.config.mjs', 'tsconfig.json', 'scripts/build-server.mjs', 'src', 'public', 'tests/fixtures/app'];
// Concurrent runs may still serve an older build, so a few of them are kept.
const KEPT_BUILDS = 3;

export const TEMPLATE_ADMIN_PASSWORD = 'Admin-Test-123';

const children = new Set();
let interruptedBy;

const killGroup = (child, signal) => {
  try {
    process.kill(-child.pid, signal);
  } catch {
    // The process group is already gone.
  }
};

// Ctrl+C and termination stop every process of the run; the caller still cleans up.
export function handleInterrupts() {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      interruptedBy = signal;
      for (const child of children) {
        killGroup(child, 'SIGTERM');
        const forced = setTimeout(() => killGroup(child, 'SIGKILL'), 10_000);
        child.once('close', () => clearTimeout(forced));
      }
    });
  }
  return () => interruptedBy;
}

// Each command gets its own process group, so an interrupt also reaches its grandchildren.
export function run(command, args, { cwd, env = process.env, capture = false, cleanup = false } = {}) {
  if (interruptedBy && !cleanup) return Promise.reject(new Error(`Interrupted by ${interruptedBy}.`));
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd, env, detached: true, stdio: ['ignore', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
    });
    if (!cleanup) children.add(child);
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr?.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => {
      children.delete(child);
      reject(error);
    });
    child.once('close', (code) => {
      children.delete(child);
      if (code === 0) resolve(stdout);
      else reject(Object.assign(new Error(`${command} ${args.join(' ')} failed (${code}).\n${stdout}${stderr}`), { code }));
    });
  });
}

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

const lines = (output) => output.split('\n').filter(Boolean);

// Removes containers, networks, volumes and images of every test project that matches.
async function removeTestResources(matches) {
  const docker = (args) => run('docker', args, { capture: true, cleanup: true });
  const projectLabel = 'com.docker.compose.project';
  const labelled = async (list, remove) => {
    const entries = lines(await docker([...list, '--filter', `label=${projectLabel}`, '--format', `{{.ID}} {{.Label "${projectLabel}"}}`]));
    const ids = entries.map((entry) => entry.split(' ')).filter(([, project]) => matches(project)).map(([id]) => id);
    if (ids.length) await docker([...remove, ...ids]);
  };
  await labelled(['ps', '--all'], ['rm', '--force', '--volumes']);
  await labelled(['network', 'ls'], ['network', 'rm']);
  const volumes = lines(await docker(['volume', 'ls', '--filter', `label=${projectLabel}`, '--format', `{{.Name}} {{.Label "${projectLabel}"}}`]))
    .map((entry) => entry.split(' ')).filter(([, project]) => matches(project)).map(([name]) => name);
  if (volumes.length) await docker(['volume', 'rm', '--force', ...volumes]);
  const images = lines(await docker(['image', 'ls', '--format', '{{.Repository}}:{{.Tag}}'])).filter(matches);
  if (images.length) await docker(['image', 'rm', ...images]);
}

export const createRunId = () => `${RUN_PREFIX}${process.pid}-${randomBytes(4).toString('hex')}`;

export const removeRun = (runId) => removeTestResources((name) => name.startsWith(runId));

// Leftovers of runs that were killed before they could clean up. The name carries the runner's PID.
export const removeAbandonedRuns = () => removeTestResources((name) => {
  const pid = name.startsWith(RUN_PREFIX) ? Number.parseInt(name.slice(RUN_PREFIX.length), 10) : Number.NaN;
  return Number.isInteger(pid) && !isAlive(pid);
});

async function startTemplateDatabase(root, runId) {
  const database = {
    LEETNET_DB_NAME: 'leetnet_template',
    LEETNET_DB_USER: 'leetnet_test',
    LEETNET_DB_PASSWORD: 'leetnet_test_only',
  };
  const env = { ...process.env, ...database, LEETNET_DB_PORT: '0', LEETNET_MIGRATIONS_DIR: join(root, 'db/migrations') };
  const compose = (args) => run('docker', [
    'compose', '--env-file', '/dev/null', '-p', runId,
    '-f', join(root, 'compose.yaml'), '-f', join(root, 'compose.build.yaml'), '-f', join(root, 'compose.local.yaml'),
    '-f', join(root, 'tests/fixtures/compose.test-database.yaml'), ...args,
  ], { cwd: root, env, capture: true });
  await compose(['up', '-d', '--wait', 'db']);
  await compose(['run', '--rm', 'flyway']);
  const port = new URL(`http://${(await compose(['port', 'db', '5432'])).trim()}`).port;
  // The same code the initialize service runs, without building its image.
  await run(process.execPath, ['--conditions=react-server', 'src/server/installation/cli.ts'], {
    cwd: root,
    env: { ...process.env, ...database, LEETNET_DB_HOST: '127.0.0.1', LEETNET_DB_PORT: port, LEETNET_ADMIN_PASSWORD: TEMPLATE_ADMIN_PASSWORD },
    capture: true,
  });
  return { ...database, port };
}

function hashBuildInputs(root) {
  const hash = createHash('sha256').update(process.version);
  const add = (path) => {
    if (statSync(path).isDirectory()) {
      for (const entry of readdirSync(path).sort()) add(join(path, entry));
    } else {
      const content = readFileSync(path);
      hash.update(`\0${relative(root, path)}\0${content.length}\0`).update(content);
    }
  };
  for (const input of BUILD_INPUTS) add(join(root, input));
  return hash.digest('hex').slice(0, 16);
}

// A production build in its own directory. The project's .next and the Docker image stay untouched.
async function buildApp(root, timing) {
  const cache = join(root, '.cache/leetnet-test-build');
  const target = join(cache, hashBuildInputs(root));
  timing.build = { ms: 0, cached: existsSync(target) };
  if (timing.build.cached) {
    utimesSync(target, new Date(), new Date());
    return target;
  }
  const staging = join(cache, `staging-${process.pid}`);
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  try {
    for (const input of BUILD_INPUTS) {
      if (input !== 'tests/fixtures/app') cpSync(join(root, input), join(staging, input), { recursive: true });
    }
    // Pages that only tests may reach, laid over the copy of the app.
    cpSync(join(root, 'tests/fixtures/app'), staging, { recursive: true });
    symlinkSync(join(root, 'node_modules'), join(staging, 'node_modules'), 'dir');
    process.stdout.write('Building the app for this test run...\n');
    const started = Date.now();
    await run(process.execPath, ['node_modules/next/dist/bin/next', 'build'], {
      cwd: staging, capture: true,
      env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', ...(process.env.CI ? {} : { LEETNET_TEST_BUILD: '1' }) },
    });
    await run(process.execPath, ['scripts/build-server.mjs'], { cwd: staging, capture: true });
    timing.build.ms = Date.now() - started;
    try {
      renameSync(staging, target);
    } catch (error) {
      // A concurrent run finished the same build first.
      if (!existsSync(target)) throw error;
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  pruneBuilds(cache);
  return target;
}

function pruneBuilds(cache) {
  const entries = readdirSync(cache);
  for (const entry of entries.filter((name) => name.startsWith('staging-'))) {
    if (!isAlive(Number(entry.slice('staging-'.length)))) rmSync(join(cache, entry), { recursive: true, force: true });
  }
  const builds = entries.filter((name) => !name.startsWith('staging-') && existsSync(join(cache, name)))
    .sort((a, b) => statSync(join(cache, b)).mtimeMs - statSync(join(cache, a)).mtimeMs);
  for (const entry of builds.slice(KEPT_BUILDS)) rmSync(join(cache, entry), { recursive: true, force: true });
}

// Returns the variables the fixtures in tests/fixtures/ read.
export async function prepareTestEnvironment(root, runId, timing) {
  const buildDir = await buildApp(root, timing);
  const started = Date.now();
  const database = await startTemplateDatabase(root, runId);
  timing.databaseMs = Date.now() - started;
  return {
    LEETNET_TEST_BUILD_DIR: buildDir,
    LEETNET_TEST_DB_PORT: database.port,
    LEETNET_TEST_DB_USER: database.LEETNET_DB_USER,
    LEETNET_TEST_DB_PASSWORD: database.LEETNET_DB_PASSWORD,
    LEETNET_TEST_TEMPLATE: database.LEETNET_DB_NAME,
    LEETNET_TEST_ADMIN_PASSWORD: TEMPLATE_ADMIN_PASSWORD,
  };
}

// Enumerates every route handler under src/app and checks the frame each one must have, so that a new route
// without it fails here: anonymous requests are refused, foreign origins are refused, and the admin API
// refuses participants before it looks at what they sent.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const methodExport = /^export (?:async function|function|const) (GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b/gm;

const routes = globSync('src/app/**/route.ts').sort().map((file) => {
  const source = readFileSync(file, 'utf8');
  // Methods exported in another way would go unnoticed.
  assert.doesNotMatch(source, /^export (?:\{|\*|default)/m, `${file}: export each method with "export function" or "export const"`);
  const methods = [...source.matchAll(methodExport)].map((match) => match[1]!);
  assert.notEqual(methods.length, 0, `${file}: no exported method found`);
  const path = file.replace(/^src\/app/, '').replace(/\/route\.ts$/, '').replace(/\/\([^)]+\)/g, '') || '/';
  return { path, methods };
});

// Entries that are meant to work without a session. The logo is the tab icon of the sign-in page too,
// and Docker asks /health without signing in.
const withoutSession = new Set(['POST /login', 'POST /logout', 'POST /language', 'GET /logo', 'GET /health']);
const changing = (method: string) => method !== 'GET' && method !== 'HEAD';
const withId = (path: string, id: string) => path.replace(/\[[^\]]+\]/g, id);

test('Every route handler refuses anonymous clients and foreign origins, and the admin API refuses participants.', async (t) => {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Participant-Test-123');
  await app.installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a CROSS JOIN installation i WHERE a.nickname = 'Gast';
  `);
  const cookie = async (nickname: string, password: string) =>
    (await app.login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const admin = await cookie('Admin', 'Admin-Test-123');
  const participant = await cookie('Gast', 'Participant-Test-123');

  const send = (method: string, path: string, headers: Record<string, string>, body = 'intent=delete&name=x') =>
    app.request(path, {
      method,
      headers: { ...headers, ...(changing(method) ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
      body: changing(method) ? body : undefined,
    });

  const problems: string[] = [];
  for (const { path, methods } of routes) {
    for (const method of methods) {
      const label = `${method} ${path}`;
      const target = withId(path, '1');

      if (!withoutSession.has(label)) {
        const response = await send(method, target, { Origin: app.origin });
        const location = response.headers.get('location') ?? '';
        const redirectsToSignIn = [303, 307].includes(response.status) && location.includes('login=required');
        if (response.status !== 401 && !redirectsToSignIn) {
          problems.push(`${label}: anonymous -> ${response.status} ${location}`);
        }
      }

      if (changing(method)) {
        // Refused even with every right.
        const response = await send(method, target, { Origin: 'http://example.invalid', Cookie: admin });
        if (response.status !== 403) problems.push(`${label}: foreign origin -> ${response.status}`);
      }

      if (path.startsWith('/admin/api/')) {
        // Neither an unknown or malformed id nor an empty or wrong body may be answered before the right is checked.
        for (const id of ['1', '999999', 'x']) {
          for (const body of ['', 'intent=delete&name=x']) {
            const response = await send(method, withId(path, id), { Origin: app.origin, Cookie: participant }, body);
            const answer = response.status === 403 ? await response.json() as { reason?: string } : null;
            // A switched-off area would answer 403 without ever asking for the right.
            if (!answer || answer.reason === 'feature-off') {
              problems.push(`${label} (id ${id}, body "${body}"): participant -> ${response.status} ${answer?.reason ?? ''}`);
            }
          }
        }
      }
    }
  }
  assert.ok(routes.some(({ path }) => path.startsWith('/admin/api/')));
  assert.deepEqual([...new Set(problems)], []);
});

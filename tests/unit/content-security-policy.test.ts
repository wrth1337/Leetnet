import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentSecurityPolicy } from '../../src/app/content-security-policy';

const directives = (development: boolean) => new Map(contentSecurityPolicy('abc123==', development)
  .split('; ').map((entry) => [entry.split(' ')[0]!, entry.split(' ').slice(1).join(' ')]));

test('In production only scripts with the nonce run, and nothing is unsafe.', () => {
  const policy = directives(false);
  assert.equal(policy.get('script-src'), "'self' 'nonce-abc123==' 'strict-dynamic'");
  assert.equal(policy.get('style-src'), "'self'");
  for (const [name, value] of [['default-src', "'none'"], ['object-src', "'none'"], ['base-uri', "'none'"],
    ['form-action', "'self'"], ['frame-ancestors', "'none'"], ['connect-src', "'self'"]]) assert.equal(policy.get(name!), value);
  assert.doesNotMatch(contentSecurityPolicy('abc', false), /unsafe|upgrade-insecure/);
});

test('Development additionally allows eval for React and injected styles for hot reloading, nothing else.', () => {
  const [production, development] = [directives(false), directives(true)];
  assert.equal(development.get('script-src'), `${production.get('script-src')} 'unsafe-eval'`);
  assert.equal(development.get('style-src'), "'self' 'unsafe-inline'");
  for (const [name, value] of production) if (name !== 'script-src' && name !== 'style-src') assert.equal(development.get(name), value);
});

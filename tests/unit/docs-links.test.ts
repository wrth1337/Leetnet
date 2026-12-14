import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '../..');

function markdownIn(directory: string): string[] {
  return readdirSync(join(root, directory), { recursive: true, encoding: 'utf8' })
    // Worktrees of other sessions are whole checkouts with their own node_modules.
    .filter((name) => name.endsWith('.md') && !name.startsWith('worktrees/'))
    .map((name) => join(directory, name));
}

const documents = [
  ...readdirSync(root).filter((name) => name.endsWith('.md')),
  ...markdownIn('docs'),
  ...markdownIn('.claude'),
];

/** Removes code, where brackets are not links. */
function prose(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/^```[\s\S]*?^```/gm, '')
    .replace(/`[^`\n]*`/g, 'code');
}

/** Heading anchors as GitHub derives them. */
function anchors(path: string): Set<string> {
  const found = new Set<string>();
  const headings = readFileSync(path, 'utf8')
    .replace(/^```[\s\S]*?^```/gm, '')
    .matchAll(/^#{1,6} +(.+)$/gm);
  for (const [, heading] of headings) {
    const slug = heading!.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    let unique = slug;
    for (let repeat = 1; found.has(unique); repeat += 1) unique = `${slug}-${repeat}`;
    found.add(unique);
  }
  return found;
}

test('every relative link, anchor and image in the documentation resolves', () => {
  const broken: string[] = [];
  for (const document of documents) {
    const text = prose(join(root, document));
    const targets = [
      ...text.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g),
      ...text.matchAll(/<(?:a|img|source)\b[^>]*?\b(?:href|src|srcset)="([^"]+)"/g),
    ];
    for (const [, target] of targets) {
      if (/^[a-z][a-z+.-]*:/i.test(target!)) continue;
      const [file, anchor] = target!.split('#');
      const path = file ? resolve(root, dirname(document), decodeURI(file)) : join(root, document);
      if (!existsSync(path)) broken.push(`${document}: ${target} (missing file)`);
      else if (anchor && path.endsWith('.md') && !anchors(path).has(decodeURIComponent(anchor))) {
        broken.push(`${document}: ${target} (missing anchor in ${relative(root, path)})`);
      }
    }
  }
  assert.deepEqual(broken, []);
});

test('every image in the documentation has an alternative text', () => {
  const silent: string[] = [];
  for (const document of documents) {
    const text = prose(join(root, document));
    for (const [image] of text.matchAll(/!\[\]\([^)]*\)|<img\b[^>]*>/g)) {
      if (!/\balt="[^"]+"/.test(image)) silent.push(`${document}: ${image}`);
    }
  }
  assert.deepEqual(silent, []);
});

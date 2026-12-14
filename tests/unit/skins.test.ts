import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { groupColors } from '../../src/domain/group-colors';
import { defaultSkin, isSkinId, resolveSkin, skins } from '../../src/domain/skins';

const folder = new URL('../../src/ui/skins/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder), 'utf8');
// Same order as the imports in src/app/layout.tsx.
const baseFiles = ['tokens', 'shell', 'forms', 'components', 'content', 'home', 'admin', 'chat', 'files', 'notifications'];
const base = baseFiles.map((name) => read(`base/${name}.css`)).join('\n');
const used = [...new Set([...base.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((match) => match[1]!))];
const declarations = (css: string) => Object.fromEntries(
  [...css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1]!, match[2]!.trim()]),
);
const sharedTokens = declarations(read('base/tokens.css').match(/:root\s*\{([^}]*)\}/)?.[1] ?? '');

// docs/design-system.md is the source of the tokens: its tables list each token with its value(s).
const designSystem = readFileSync(new URL('../../docs/design-system.md', import.meta.url), 'utf8');
const between = (start: string, end: string) => designSystem.slice(designSystem.indexOf(start), designSystem.indexOf(end));
const tableRows = (text: string) => [...text.matchAll(/^\| `(--[a-z0-9-]+)` \|((?: `[^`]+` \|)+)/gm)]
  .map((match) => [match[1]!, [...match[2]!.matchAll(/`([^`]+)`/g)].map((value) => value[1]!)] as const);
const documentedShared = tableRows(between('## Scales for all skins', '## Skin tokens'));
const documentedSkin = tableRows(between('## Skin tokens', '### Contrast'));
test('Every registered skin has a stylesheet and every stylesheet is registered.', () => {
  const files = readdirSync(folder).filter((name) => name.endsWith('.css')).map((name) => name.slice(0, -4));
  assert.deepEqual(files.sort(), skins.map((skin) => skin.id).sort());
});

test('The layout imports every base stylesheet in the order of the cascade, before the skins.', () => {
  assert.deepEqual(readdirSync(new URL('base/', folder)).sort(), baseFiles.map((name) => `${name}.css`).sort());
  const layout = readFileSync(new URL('../../src/app/layout.tsx', import.meta.url), 'utf8');
  const imported = [...layout.matchAll(/import '@\/ui\/skins\/([^']+)\.css';/g)].map((match) => match[1]!);
  assert.deepEqual(imported.slice(0, baseFiles.length), baseFiles.map((name) => `base/${name}`));
  assert.deepEqual(imported.slice(baseFiles.length).sort(), skins.map((skin) => skin.id).sort());
});

test('Every skin defines all tokens the base stylesheets use that tokens.css does not define.', () => {
  assert.ok(used.length > 15);
  for (const skin of skins) {
    const tokens = tokensOf(skin.id);
    for (const token of used.filter((name) => !(name in sharedTokens))) {
      assert.ok(token in tokens, `${skin.id} lacks ${token}`);
    }
  }
});

test('tokens.css and the skins carry exactly the tokens and values of docs/design-system.md.', () => {
  assert.ok(documentedShared.length > 30 && documentedSkin.length > 40);
  assert.deepEqual(Object.keys(sharedTokens).sort(), documentedShared.map(([name]) => name).sort());
  for (const [name, [value]] of documentedShared) assert.equal(sharedTokens[name], value, name);

  // The skin columns follow the order of the registry.
  const header = between('## Skin tokens', '### Contrast').split('\n').find((line) => line.startsWith('| Token |'))!;
  assert.deepEqual(header.split('|').map((cell) => cell.trim()).slice(2, 2 + skins.length), skins.map((skin) => skin.label));
  skins.forEach((skin, index) => {
    const tokens = tokensOf(skin.id);
    for (const [name, values] of documentedSkin) {
      assert.equal(values.length, skins.length, `${name} needs one value per skin`);
      assert.equal(tokens[name], values[index], `${skin.id}: ${name}`);
    }
    // A skin has no tokens besides the documented ones.
    assert.deepEqual(Object.keys(tokens).sort(), documentedSkin.map(([name]) => name).sort(), skin.id);
    // Skins keep the shared scales: spacing, type and widths are the same everywhere.
    for (const name of Object.keys(tokens)) assert.ok(!(name in sharedTokens), `${skin.id} overrides ${name}`);
  });
});

test('Every skin maps every group colour to a background, text and edge of the chip, and the chip uses them.', () => {
  for (const { id } of groupColors) {
    for (const part of ['background', 'text', 'edge']) {
      const token = `--group-${id}-${part}`;
      assert.ok(used.includes(token), `the base stylesheets do not use ${token}`);
      for (const skin of skins) assert.ok(token in tokensOf(skin.id), `${skin.id} lacks ${token}`);
    }
  }
});

test('Every base rule in the heading font also takes the heading colour and shadow of the skin.', () => {
  // The brand mark writes on the accent tile; the latest announcement gets both from .home-announcement-title.
  const exceptions = ['.brand-mark', '.home-announcement-latest .home-announcement-title'];
  const rules = [...base.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((rule) => rule[2]!.includes('var(--font-heading)'))
    .map((rule) => ({ selector: rule[1]!.trim(), body: rule[2]! }));
  assert.ok(rules.length > 15);
  for (const { selector, body } of rules.filter((rule) => !exceptions.includes(rule.selector))) {
    assert.match(body, /[\s;]color: var\(--heading-color\);/, `${selector} lacks the heading colour`);
    assert.match(body, /text-shadow: var\(--heading-shadow\);/, `${selector} lacks the heading shadow`);
  }
});

test('Unknown skins are rejected and a missing or removed choice falls back to the default.', () => {
  assert.equal(isSkinId('catppuccin-mocha'), true);
  assert.equal(defaultSkin, 'catppuccin-mocha');
  assert.equal(isSkinId('neon'), false);
  assert.equal(isSkinId(undefined), false);
  assert.equal(resolveSkin('catppuccin-mocha'), 'catppuccin-mocha');
  assert.equal(resolveSkin(null), defaultSkin);
  assert.equal(resolveSkin('removed-skin'), defaultSkin);
});

function tokensOf(skinId: string): Record<string, string> {
  const css = read(`${skinId}.css`).replace(/\/\*[\s\S]*?\*\//g, '');
  return declarations(css.match(new RegExp(`\\[data-skin='${skinId}'\\]\\s*\\{([^}]*)\\}`))?.[1] ?? '');
}

// A token may point to another one, such as the primary button that takes the accent.
function colourOf(tokens: Record<string, string>, name: string): string {
  const value = tokens[name]!;
  const reference = value.match(/^var\((--[a-z0-9-]+)\)$/)?.[1];
  return reference ? colourOf(tokens, reference) : value;
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string) {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

// Text colours with the surfaces they appear on (4.5:1) and non-text colours (3:1).
// Disabled controls are exempt from contrast rules and are left out on purpose.
const textPairs: Record<string, string[]> = {};
const nonTextPairs: Record<string, string[]> = {};

// The design system roles (docs/design-system.md, "Contrast").
const surfaces = ['--surface-ground', '--surface-content', '--surface-raised', '--surface-sunken', '--surface-overlay'];
for (const role of ['--text-primary', '--text-secondary', '--text-muted', '--accent', '--link', '--success', '--warning', '--danger']) {
  textPairs[role] = surfaces;
}
textPairs['--text-primary'] = [...surfaces, '--surface-strong', '--state-selected'];
textPairs['--heading-color'] = [...surfaces, '--surface-strong', '--state-selected'];
textPairs['--on-accent'] = ['--accent'];
for (const { id } of groupColors) textPairs[`--group-${id}-text`] = [`--group-${id}-background`];
textPairs['--button-primary-text'] = ['--button-primary-background'];
textPairs['--avatar-text'] = ['--avatar-1', '--avatar-2', '--avatar-3', '--avatar-4'];
nonTextPairs['--focus'] = [...surfaces, '--surface-strong'];
nonTextPairs['--line-input'] = ['--surface-content', '--surface-raised', '--surface-sunken', '--surface-overlay'];
// The icon on the tile of a file.
for (const kind of ['archive', 'text', 'pdf', 'video', 'image', 'program']) nonTextPairs[`--file-${kind}`] = ['--surface-sunken'];

test('Every skin keeps text and focus colours readable on the surfaces they appear on.', () => {
  // The CS 1.6 skin keeps its original look; its border colours are four values and not checked here.
  for (const skin of skins) {
    const tokens = tokensOf(skin.id);
    const checks: [Record<string, string[]>, number][] = [[textPairs, 4.5], [nonTextPairs, 3]];
    for (const [pairs, minimum] of checks) {
      for (const [foreground, backgrounds] of Object.entries(pairs)) {
        for (const background of backgrounds) {
          const fg = colourOf(tokens, foreground);
          // Only headings may keep the colour around them; any other value has to be checkable.
          if (foreground === '--heading-color' && fg === 'currentColor') continue;
          assert.match(fg, /^#[0-9a-f]{6}$/i, `${skin.id}: ${foreground} is no hex colour`);
          const ratio = contrast(fg, colourOf(tokens, background));
          assert.ok(ratio >= minimum, `${skin.id}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1, needs ${minimum}:1`);
        }
      }
    }
  }
});

test('Catppuccin Mocha uses the palette colours and a local Inter font without pixel fonts.', () => {
  const tokens = tokensOf('catppuccin-mocha');
  assert.equal(tokens['--surface-content'], '#1e1e2e');
  assert.equal(tokens['--text-primary'], '#cdd6f4');
  assert.equal(tokens['--accent'], '#cba6f7');
  assert.equal(tokens['--link'], '#89b4fa');
  assert.equal(tokens['--danger'], '#f38ba8');
  assert.equal(tokens['--focus'], '#b4befe');
  assert.match(tokens['--font-body']!, /^'Inter', system-ui/);
  assert.match(tokens['--font-heading']!, /^'Inter', system-ui/);
  const css = read('catppuccin-mocha.css');
  assert.doesNotMatch(css, /Pixel/i);
  assert.match(css, /url\('\/fonts\/Inter-latin\.woff2'\)/);
  assert.notEqual(tokens['--radius-md'], '0');
  assert.notEqual(tokens['--radius-lg'], '0');
});

test('MMO uses a local Marcellus heading font, a golden accent and a red primary button.', () => {
  const tokens = tokensOf('mmo');
  assert.match(tokens['--font-heading']!, /^'Marcellus', /);
  assert.match(tokens['--font-body']!, /^'Inter', system-ui/);
  assert.equal(tokens['--accent'], '#f2c94c');
  assert.equal(tokens['--button-primary-background'], '#75150f');
  assert.equal(tokens['--button-primary-text'], '#ffd75e');
  const css = read('mmo.css');
  assert.match(css, /url\('\/fonts\/Marcellus-latin\.woff2'\)/);
  // Its own gradients only: no images of any game, no other files.
  assert.deepEqual([...css.matchAll(/url\(([^)]*)\)/g)].map((match) => match[1]), ["'/fonts/Marcellus-latin.woff2'"]);
});

test('RTS uses a local Cinzel heading font, a golden accent and a blue primary button.', () => {
  const tokens = tokensOf('rts');
  assert.match(tokens['--font-heading']!, /^'Cinzel', /);
  assert.match(tokens['--font-body']!, /^'Inter', system-ui/);
  assert.equal(tokens['--accent'], '#fcd312');
  assert.equal(tokens['--button-primary-background'], '#1b2f9e');
  assert.equal(tokens['--button-primary-text'], '#ffd84a');
  assert.equal(tokens['--heading-color'], 'var(--accent)');
  const css = read('rts.css');
  // Its own gradients only: no images of any game, no other files.
  assert.deepEqual([...css.matchAll(/url\(([^)]*)\)/g)].map((match) => match[1]), ["'/fonts/Cinzel-latin.woff2'"]);
});

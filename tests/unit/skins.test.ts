import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { defaultSkin, isSkinId, resolveSkin, skins } from '../../src/domain/skins';

const folder = new URL('../../src/ui/skins/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder), 'utf8');
// Same order as the imports in src/app/layout.tsx.
const baseFiles = ['shell', 'forms', 'content', 'admin', 'chat'];
const base = baseFiles.map((name) => read(`base/${name}.css`)).join('\n');
const used = [...new Set([...base.matchAll(/var\((--[a-z-]+)\)/g)].map((match) => match[1]!))];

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

test('Every skin defines all tokens the base stylesheets use.', () => {
  assert.ok(used.length > 15);
  for (const skin of skins) {
    const css = read(`${skin.id}.css`);
    const block = css.match(new RegExp(`\\[data-skin='${skin.id}'\\]\\s*\\{([^}]*)\\}`))?.[1] ?? '';
    for (const token of used) {
      assert.match(block, new RegExp(`${token}\\s*:`), `${skin.id} lacks ${token}`);
    }
  }
});

test('The base stylesheets contain no colour values.', () => {
  const withoutComments = base.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(withoutComments, /#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
  assert.doesNotMatch(withoutComments, /:\s*(white|black|red|green|blue|gray|grey)\b/i);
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
  const css = read(`${skinId}.css`);
  const block = css.match(new RegExp(`\\[data-skin='${skinId}'\\]\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  return Object.fromEntries([...block.matchAll(/(--[a-z-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1]!, match[2]!.trim()]));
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
const textPairs: Record<string, string[]> = {
  '--color-primary-text': ['--color-primary'],
  '--color-text': ['--color-page', '--color-shell', '--color-header', '--color-panel', '--color-control', '--color-inset', '--color-code'],
  '--color-muted': ['--color-page', '--color-shell', '--color-header', '--color-panel', '--color-inset'],
  '--color-accent': ['--color-page', '--color-shell', '--color-header', '--color-panel', '--color-control', '--color-inset'],
  '--nav-current-color': ['--nav-current-background'],
  '--color-link': ['--color-page', '--color-shell', '--color-panel', '--color-inset'],
  '--color-success': ['--color-page', '--color-shell', '--color-panel', '--color-inset'],
  '--color-danger': ['--color-page', '--color-shell', '--color-panel', '--color-control', '--color-inset'],
};
const nonTextPairs: Record<string, string[]> = {
  '--color-focus': ['--color-page', '--color-shell', '--color-header', '--color-panel', '--color-control', '--color-inset'],
  '--edge-sunken': ['--color-panel', '--color-shell'], // boundary of input fields
};

test('Every skin keeps text and focus colours readable on the surfaces they appear on.', () => {
  // The CS 1.6 skin keeps its original look; its border colours are four values and not checked here.
  for (const skin of skins) {
    const tokens = tokensOf(skin.id);
    const checks: [Record<string, string[]>, number][] = [[textPairs, 4.5], [nonTextPairs, 3]];
    for (const [pairs, minimum] of checks) {
      for (const [foreground, backgrounds] of Object.entries(pairs)) {
        for (const background of backgrounds) {
          const fg = tokens[foreground]!;
          if (!/^#[0-9a-f]{6}$/i.test(fg)) continue;
          const ratio = contrast(fg, tokens[background]!);
          assert.ok(ratio >= minimum, `${skin.id}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1, needs ${minimum}:1`);
        }
      }
    }
  }
});

test('Catppuccin Mocha uses the palette colours and a local Inter font without pixel fonts.', () => {
  const tokens = tokensOf('catppuccin-mocha');
  assert.equal(tokens['--color-page'], '#1e1e2e');
  assert.equal(tokens['--color-text'], '#cdd6f4');
  assert.equal(tokens['--color-accent'], '#cba6f7');
  assert.equal(tokens['--color-link'], '#89b4fa');
  assert.equal(tokens['--color-danger'], '#f38ba8');
  assert.equal(tokens['--color-focus'], '#b4befe');
  assert.match(tokens['--font-body']!, /^'Inter', system-ui/);
  assert.match(tokens['--font-heading']!, /^'Inter', system-ui/);
  const css = read('catppuccin-mocha.css');
  assert.doesNotMatch(css, /Pixel/i);
  assert.match(css, /url\('\/fonts\/Inter-latin\.woff2'\)/);
  assert.notEqual(tokens['--radius-control'], '0');
  assert.notEqual(tokens['--radius-surface'], '0');
});

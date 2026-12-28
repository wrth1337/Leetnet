// Stylesheet rule (docs/design-system.md, "Tokens in code"): colours and pixel values live only in tokens.
// Literal values are allowed in src/ui/skins/base/tokens.css and in the token block [data-skin='<id>'] of a
// skin file (src/ui/skins/<id>.css). Everywhere else a stylesheet uses var(--…). Media queries may only use the
// --breakpoint-* values from tokens.css (and +1px for min-width). There are no exceptions.
// The v0.9 patterns are checked here too (docs/design-checklist.md): frame colours, motion durations, and in
// components the shared file-kind icons and the row menu.
import { error, log } from 'node:console';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import process from 'node:process';

const tokenFile = 'src/ui/skins/base/tokens.css';

const colourFunction = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;
const hexColour = /#[0-9a-f]{3,8}\b/i;
const pixel = /(?<![\w.#-])-?(?:\d+\.?\d*|\.\d+)px\b/i;
// CSS named colours; transparent, currentColor and the CSS-wide keywords stay allowed.
const namedColours = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown '
  + 'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray '
  + 'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue '
  + 'darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite '
  + 'forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory '
  + 'khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen '
  + 'lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime '
  + 'limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue '
  + 'mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive '
  + 'olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum '
  + 'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue '
  + 'slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke '
  + 'yellow yellowgreen').split(' '));
// Properties whose values are names, not colours (font families, grid areas, animations, counters).
const namedValueProperties = /^(?:font-family|font|grid-template-areas|grid-area|animation-name|animation|counter-reset|counter-increment|content|list-style-type|transition-property|will-change)$/i;

// Frame colours (docs/design-system.md, "Surfaces instead of frames"): a border takes its colour from an edge or line
// token, a state colour or a group edge. Surface and fill tokens never draw a frame. Widths are not colours.
const frameColour = /^--(?:edge-[a-z-]+|line-[a-z-]+|[a-z-]+-edge|danger|success|warning|accent|focus|text-disabled|surface-ground|print-ink)$/;
const frameWidth = /^--(?:border-width|hairline|focus-ring-width|space-[a-z0-9-]+)$/;
// Type roles (docs/design-system.md, "Typography"): headings, titles and meta lines take a --font-size-* role,
// not a step of the --text-* scale. Small uppercase labels stay --text-xs. The projector view has its own tokens,
// the time in the narrow chat gutter has to fit beside the avatar column.
const headingSelector = /(?:^|[\s>+~,(])h[1-6]\b|-(?:title|heading)\b/;
const metaSelector = /-(?:meta|time)\b|(?:^|[\s>+~,(])time\b/;
const gutterSelector = /-gutter-time\b/;
const borderProperty = /^border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?$/i;
// Motion (docs/design-system.md, "Fonts, icons, motion"): times come from --duration-* tokens. 0 and 1ms stay allowed.
const motionProperty = /^(?:transition|transition-duration|transition-delay|animation|animation-duration|animation-delay)$/i;
const timeLiteral = /(?<![\w.-])(\d*\.?\d+)(m?s)\b/gi;

// Splits a stylesheet into preludes (selectors, at-rules) and declarations with the line their text starts on.
// Comments are skipped; strings and url() are blanked so their contents never match.
function statements(css) {
  const result = [];
  let buffer = '';
  let raw = ''; // the same text with strings kept, for selectors such as [data-skin='cs16']
  let line = 1;
  let startLine = 1;
  const stack = [];
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    if (char === '/' && css[index + 1] === '*') {
      const end = css.indexOf('*/', index + 2);
      const text = css.slice(index, end < 0 ? css.length : end + 2);
      line += text.split('\n').length - 1;
      index += text.length - 1;
      continue;
    }
    if (char === '"' || char === "'") {
      const end = css.indexOf(char, index + 1);
      const text = css.slice(index, end < 0 ? css.length : end + 1);
      buffer += `${char}${' '.repeat(Math.max(0, text.length - 2))}${char}`;
      raw += text;
      line += text.split('\n').length - 1;
      index += text.length - 1;
      continue;
    }
    if (char === '\n') line += 1;
    if (!buffer.trim()) startLine = line;
    if (char === '{' || char === ';' || char === '}') {
      const text = buffer.replace(/url\([^)]*\)/gi, 'url()').trim();
      const context = stack.at(-1) ?? null;
      if (char === '{') {
        const selector = raw.replace(/\s+/g, ' ').trim();
        result.push({ kind: 'prelude', text, startLine, context });
        stack.push(selector);
      } else if (text) {
        result.push({ kind: 'declaration', text, startLine, context });
      }
      if (char === '}') stack.pop();
      buffer = '';
      raw = '';
      continue;
    }
    buffer += char;
    raw += char;
  }
  return result;
}

function breakpointsOf(root) {
  const file = join(root, tokenFile);
  if (!existsSync(file)) return new Set();
  const css = readFileSync(file, 'utf8');
  const values = [...css.matchAll(/--breakpoint-[a-z-]+\s*:\s*(\d+)px/g)].map((match) => Number(match[1]));
  return new Set(values.flatMap((value) => [value, value + 1]));
}

function colourIn(property, value) {
  if (hexColour.test(value) || colourFunction.test(value)) return true;
  if (namedValueProperties.test(property)) return false;
  return value.replace(/var\([^)]*\)/g, '').split(/[\s,()/]+/).some((word) => namedColours.has(word.toLowerCase()));
}

export function checkStyles(root, files) {
  const breakpoints = breakpointsOf(root);
  const violations = [];
  for (const file of files) {
    const path = relative(root, file).split(sep).join('/');
    const skin = path.match(/^src\/ui\/skins\/([^/]+)\.css$/)?.[1];
    const tokenBlock = skin ? `[data-skin='${skin}']` : null;
    for (const statement of statements(readFileSync(file, 'utf8'))) {
      const found = [];
      if (statement.kind === 'prelude') {
        if (/^@(media|container)\b/i.test(statement.text)) {
          for (const match of statement.text.matchAll(/(\d+(?:\.\d+)?)px/g)) {
            if (!breakpoints.has(Number(match[1]))) found.push(['media-breakpoint', `${match[0]} is no --breakpoint-* value`]);
          }
        }
      } else {
        const colon = statement.text.indexOf(':');
        const property = statement.text.slice(0, colon).trim();
        const value = statement.text.slice(colon + 1).trim();
        const isToken = property.startsWith('--');
        const tokenPlace = path === tokenFile || (tokenBlock !== null && statement.context === tokenBlock);
        if (isToken && tokenPlace) continue;
        const step = property === 'font-size' ? value.match(/var\(\s*(--text-[\w-]+)/)?.[1] : undefined;
        const selector = statement.context ?? '';
        if (step && !path.endsWith('/screen.css') && !gutterSelector.test(selector)
          && (metaSelector.test(selector) || (headingSelector.test(selector) && step !== '--text-xs'))) {
          found.push(['type-role', `${selector}: ${step} instead of a --font-size-* role`]);
        }
        if (borderProperty.test(property)) {
          for (const [, name] of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
            if (!frameWidth.test(name) && !frameColour.test(name)) found.push(['frame-token', `${property}: ${name} is no edge or line token`]);
          }
        }
        if (motionProperty.test(property)) {
          const bare = value.replace(/var\([^)]*\)/g, '');
          for (const match of bare.matchAll(timeLiteral)) {
            const milliseconds = Number(match[1]) * (match[2].toLowerCase() === 's' ? 1000 : 1);
            if (milliseconds > 1) found.push(['duration-token', `${property}: ${match[0]} is no --duration-* token`]);
          }
        }
        const literal = colourIn(property, value) || pixel.test(value);
        if (isToken && literal) {
          found.push(['no-token-outside-token-file', `${property} is defined with a literal value outside the token files`]);
        } else {
          if (colourIn(property, value)) found.push(['no-color-literal', `${property}: ${value}`]);
          if (pixel.test(value)) found.push(['no-px-literal', `${property}: ${value}`]);
        }
      }
      for (const [rule, message] of found) violations.push({ path, line: statement.startLine, rule, message });
    }
  }
  return violations;
}

// Component patterns: each one has a single owner file, everything else uses the shared component.
const patterns = [
  {
    rule: 'file-icon-mapping',
    match: /\b(?:TextFileIcon|PdfFileIcon|VideoFileIcon|ImageFileIcon|ProgramFileIcon)\b/g,
    owners: ['src/ui/icons.tsx', 'src/ui/components/file-type-tile.tsx'],
    message: 'file kind icons only through FileTypeTile',
  },
  {
    rule: 'row-actions-component',
    match: /\bMoreIcon\b|className=(?:"[^"]*|'[^']*|\{`[^`]*)\brow-menu\b/g,
    owners: ['src/ui/icons.tsx', 'src/ui/components/row-menu.tsx'],
    message: 'row actions only through RowMenu',
  },
  {
    rule: 'mention-component',
    match: /className=(?:"[^"]*|'[^']*|\{`[^`]*)\bmention\b/g,
    owners: ['src/ui/components/mention.tsx'],
    message: 'mentions only through Mention',
  },
  {
    rule: 'reaction-component',
    match: /className=(?:"[^"]*|'[^']*|\{`[^`]*)\breaction-(?:bar|chip)/g,
    owners: ['src/ui/components/reactions.tsx'],
    message: 'reactions only through ReactionBar and ReactionChips',
  },
  {
    rule: 'repeatable-fields-component',
    match: /className=(?:"[^"]*|'[^']*|\{`[^`]*)\brepeatable-/g,
    owners: ['src/ui/components/repeatable-fields.tsx'],
    message: 'repeatable field lists only through RepeatableFields',
  },
  {
    rule: 'result-bars-component',
    match: /className=(?:"[^"]*|'[^']*|\{`[^`]*)\bresult-bar/g,
    owners: ['src/ui/components/result-bars.tsx'],
    message: 'result bars only through ResultBars',
  },
  {
    rule: 'screen-slide-component',
    match: /className=(?:"[^"]*|'[^']*|\{`[^`]*)\bscreen-(?:slide|entry|title|overline|tiles?|bar|board|tree|match|matches|tables?)\b/g,
    owners: ['src/ui/components/screen-slide.tsx', 'src/ui/components/screen-board.tsx'],
    message: 'projector slides only through the components of screen-slide.tsx and screen-board.tsx',
  },
  {
    // Both set the position of a popup only after it was opened in the browser.
    rule: 'no-style-attribute',
    match: /\bstyle=\{/g,
    owners: ['src/ui/components/select.tsx', 'src/ui/components/tooltip.tsx'],
    message: 'no style attribute, the Content-Security-Policy drops it in server markup',
  },
];

export function checkPatterns(root, files) {
  const violations = [];
  for (const file of files) {
    const path = relative(root, file).split(sep).join('/');
    const text = readFileSync(file, 'utf8');
    for (const { rule, match, owners, message } of patterns) {
      if (owners.includes(path)) continue;
      for (const found of text.matchAll(match)) {
        violations.push({ path, line: text.slice(0, found.index).split('\n').length, rule, message: `${found[0].trim()}: ${message}` });
      }
    }
  }
  return violations;
}

if (import.meta.main) {
  const root = process.cwd();
  const files = globSync('src/**/*.css', { cwd: root }).sort().map((file) => join(root, file));
  const components = globSync('src/**/*.tsx', { cwd: root }).sort().map((file) => join(root, file));
  const violations = [...checkStyles(root, files), ...checkPatterns(root, components)];
  for (const { path, line, rule, message } of violations) error(`${path}:${line}  ${rule}  ${message}`);
  if (violations.length) {
    error('Use the tokens and components from docs/design-system.md and docs/design-checklist.md.');
    process.exitCode = 1;
  } else {
    log(`Stylesheets and components follow the design rules (${files.length} stylesheets, ${components.length} components).`);
  }
}

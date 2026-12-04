// Stylesheet rule (docs/design-system.md, "Tokens im Code"): colours and pixel values live only in tokens.
// Literal values are allowed in src/ui/skins/base/tokens.css and in the token block [data-skin='<id>'] of a
// skin file (src/ui/skins/<id>.css). Everywhere else a stylesheet uses var(--…). Media queries may only use the
// --breakpoint-* values from tokens.css (and +1px for min-width). There are no exceptions.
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

if (import.meta.main) {
  const root = process.cwd();
  const files = globSync('src/**/*.css', { cwd: root }).sort().map((file) => join(root, file));
  const violations = checkStyles(root, files);
  for (const { path, line, rule, message } of violations) error(`${path}:${line}  ${rule}  ${message}`);
  if (violations.length) {
    error('Use the tokens from docs/design-system.md instead of colour and pixel values.');
    process.exitCode = 1;
  } else {
    log(`Stylesheets use tokens only (${files.length} files).`);
  }
}

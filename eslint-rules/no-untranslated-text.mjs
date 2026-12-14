// Text the user reads belongs in the text modules under src/domain/i18n/texts/, in both languages.
// This rule finds text typed into the interface code: text in JSX, strings in attributes that people or
// screen readers read, and strings that read like a sentence or a label. Class names, paths, keys and messages for
// developers (console output, thrown errors, `log` options) are fine.

// Attributes whose value is read by people.
const textAttributes = new Set([
  'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'title', 'placeholder', 'alt', 'label', 'help',
  'hint', 'description', 'legend', 'caption', 'summary',
]);

// Names of HTTP headers, keys of the keyboard and similar protocol words that start with a capital letter.
const protocolWords = new Set([
  'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'PageUp', 'PageDown',
  'Location', 'Accept', 'Vary', 'Cookie', 'Authorization', 'Origin', 'Host', 'Referer', 'Range', 'Etag', 'Allow']);

// Whether the value reads like text for people: "Skip to content", "Administration", "My account".
export function looksLikeText(value) {
  const text = value.trim();
  if (!/\p{L}{2}/u.test(text)) return false;
  // Class lists, keys and paths: lowercase words, digits and separators only.
  if (/^[\p{Ll}\d_:./#@%{}$[\]()*+=&?-]+(\s+[\p{Ll}\d_:./#@%{}$[\]()*+=&?-]+)*$/u.test(text)) return false;
  if (protocolWords.has(text) || /^\p{Lu}\p{Ll}+(-\p{Lu}\p{Ll}+)+$/u.test(text)) return false;
  // A sentence or a label: several words, or one that starts with a capital letter.
  return /\p{L}{2,}\s+\p{L}+/u.test(text) || /^\p{Lu}\p{Ll}/u.test(text);
}

const isConsole = (node) => node.type === 'MemberExpression' && node.object.type === 'Identifier' && node.object.name === 'console';

// Messages for developers: console output, thrown errors and the `log` option of the route frame.
function isForDevelopers(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'CallExpression' && isConsole(parent.callee)) return true;
    if ((parent.type === 'NewExpression' || parent.type === 'CallExpression')
      && parent.callee.type === 'Identifier' && /Error$/.test(parent.callee.name)) return true;
    if (parent.type === 'Property' && !parent.computed && parent.key.type === 'Identifier' && parent.key.name === 'log') return true;
    if (parent.type === 'JSXElement' || parent.type === 'FunctionDeclaration' || parent.type === 'Program') return false;
  }
  return false;
}

function isPlainContext(node) {
  const { parent } = node;
  if (!parent) return false;
  if (['ImportDeclaration', 'ExportAllDeclaration', 'ExportNamedDeclaration', 'TSLiteralType', 'TSEnumMember', 'ImportAttribute'].includes(parent.type)) return true;
  if (parent.type === 'ExpressionStatement' && parent.directive) return true;
  if ((parent.type === 'Property' || parent.type === 'PropertyDefinition' || parent.type === 'TSPropertySignature') && parent.key === node && !parent.computed) return true;
  if (parent.type === 'MemberExpression' && parent.property === node) return true;
  if (parent.type === 'SwitchCase' && parent.test === node) return true;
  // Compared with a value of the program, such as `kind === 'ok'`.
  if (parent.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(parent.operator)) return true;
  if (parent.type === 'TaggedTemplateExpression') return true;
  return false;
}

// An attribute of a JSX element: its name, when the node is (inside) its value.
function attributeOf(node) {
  for (let current = node; current.parent; current = current.parent) {
    if (current.type === 'JSXAttribute') return current.name.type === 'JSXIdentifier' ? current.name.name : current.name.name.name;
    if (current.type === 'JSXElement' || current.type === 'JSXFragment') return null;
  }
  return null;
}

export const noUntranslatedText = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      jsxText: 'Text in JSX belongs in the text modules (src/domain/i18n/texts), in German and English.',
      attribute: 'The text of "{{ name }}" belongs in the text modules (src/domain/i18n/texts), in German and English.',
      sentence: 'This string reads like text for people: put it in the text modules (src/domain/i18n/texts), in German and English.',
    },
  },
  create(context) {
    function check(node, value, expression) {
      if (typeof value !== 'string' || !looksLikeText(value) || isPlainContext(node) || isForDevelopers(node)) return;
      const name = attributeOf(node);
      if (name !== null) {
        if (textAttributes.has(name)) context.report({ node, messageId: 'attribute', data: { name } });
        return;
      }
      void expression;
      context.report({ node, messageId: 'sentence' });
    }
    return {
      JSXText(node) {
        if (/\p{L}/u.test(node.value)) context.report({ node, messageId: 'jsxText' });
      },
      Literal(node) {
        check(node, node.value);
      },
      TemplateLiteral(node) {
        if (node.parent.type === 'TaggedTemplateExpression') return;
        check(node, node.quasis.map((part) => part.value.cooked).join('{}'));
      },
    };
  },
};

export default { rules: { 'no-untranslated-text': noUntranslatedText } };

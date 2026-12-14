import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import leetnet from './eslint-rules/no-untranslated-text.mjs';
import untranslated from './eslint-rules/untranslated-files.json' with { type: 'json' };

export default defineConfig([
  globalIgnores(['.next/**', 'out/**', 'dist/**', 'build/**', 'coverage/**', '.cache/**', '.claude/worktrees/**', 'next-env.d.ts']),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // Text for people lives in src/domain/i18n/texts, in both languages. The files below are not translated yet;
    // every translation step removes its files from the list (eslint-rules/untranslated-files.json).
    files: ['src/ui/**/*.{ts,tsx}', 'src/app/**/*.{ts,tsx}'],
    plugins: { leetnet },
    rules: { 'leetnet/no-untranslated-text': 'error' },
  },
  ...(untranslated.length ? [{ files: untranslated.map((path) => path.replace(/[[\]()]/g, '\\$&')), rules: { 'leetnet/no-untranslated-text': 'off' } }] : []),
]);

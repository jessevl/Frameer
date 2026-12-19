/**
 * @file eslint.config.mjs
 * @description ESLint flat config for Frameer's own source: typescript-eslint recommended plus the React hooks rules,
 * the same base the apps use. The apps leave `frameer/` out of their own lint, so this is the only lint Frameer gets.
 * `go/` (the Go backend kit) is not JavaScript; `npm run check:go` checks it.
 */
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage', 'go'] }, // go/ is the Go backend kit (npm run check:go)
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2021, globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
);

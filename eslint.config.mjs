import js from '@eslint/js';
import next from '@next/eslint-plugin-next';
import hooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** One set of rules for the whole repository. The type checker's knowledge is used, so forgotten awaits are caught. */
export default defineConfig(
  globalIgnores(['**/node_modules/', '**/dist/', '**/.next/', '**/next-env.d.ts', '**/generated/', '**/.tmp/', '**/.report/', '**/.results/', 'apps/web/public/']),
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: { globals: globals.node, parserOptions: { projectService: { allowDefaultProject: ['eslint.config.mjs', 'apps/web/postcss.config.mjs'] }, tsconfigRootDir: import.meta.dirname } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-console': 'error',
      'prefer-const': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports', disallowTypeAnnotations: false }],
      // A handler may be async. React and Nest both wait for it or report it.
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false, properties: false, arguments: false } }],
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { '@next/next': next, 'react-hooks': hooks },
    languageOptions: { globals: globals.browser },
    settings: { next: { rootDir: 'apps/web' } },
    rules: { ...next.configs.recommended.rules, ...next.configs['core-web-vitals'].rules, ...hooks.configs.recommended.rules },
  },
  {
    // three.js objects are meant to be changed in place on every frame, outside of React.
    files: ['apps/web/src/components/three/**', 'apps/web/src/components/hero/hero-scene.tsx'],
    rules: { 'react-hooks/immutability': 'off' },
  },
  {
    // Nest reads constructor types while the app runs, so its imports cannot be types only.
    files: ['apps/api/src/**/*.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
  { files: ['**/*.mjs'], rules: { '@typescript-eslint/no-unsafe-assignment': 'off', '@typescript-eslint/no-unsafe-member-access': 'off' } },
  {
    // Programs that people run from a terminal talk to that terminal.
    files: ['**/scripts/**', '**/*.mjs', 'prisma/seed.ts', 'tools/**', 'tests/e2e/*.ts', 'apps/api/src/cli/**'],
    rules: { 'no-console': 'off' },
  },
  {
    // Answers from the server are checked by the expectations themselves.
    files: ['**/test/**', 'tests/**', '**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/unbound-method': 'off',
      'react-hooks/rules-of-hooks': 'off',
      '@next/next/no-img-element': 'off',
      '@next/next/no-html-link-for-pages': 'off',
      'no-empty-pattern': 'off',
    },
  },
);

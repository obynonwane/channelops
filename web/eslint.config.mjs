import tseslint from 'typescript-eslint';
import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import sonarjs from 'eslint-plugin-sonarjs';

const otherApps = {
  regex: '\\.\\./(web|api|worker|admin)/src',
  message: 'Each app is self-contained: do not import from another app folder (ADR 0016).',
};

// Source files carry `eslint-disable` comments for these two rules. The rules themselves are out of scope for
// ADR 0016, so they are declared as no-ops to keep those comments valid.
const noop = { meta: { type: 'problem', schema: [] }, create: () => ({}) };

export default tseslint.config(
  { ignores: ['dist/**', '.next/**', 'node_modules/**', 'next-env.d.ts'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      'import-x': importX,
      'react-hooks': { rules: { 'exhaustive-deps': noop } },
      '@next/next': { rules: { 'no-img-element': noop } },
    },
    settings: {
      ...importX.flatConfigs.typescript.settings,
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: './tsconfig.json' })],
    },
    rules: {
      'import-x/no-cycle': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      'max-lines': ['warn', { max: 500, skipBlankLines: true, skipComments: true }],
      complexity: ['warn', 10],
      'max-depth': ['error', 4],
      'max-params': ['error', 5],
      'no-restricted-imports': ['error', { patterns: [otherApps] }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/__tests__/**', '**/*.test.{ts,tsx}'],
    plugins: { sonarjs },
    rules: {
      'sonarjs/cognitive-complexity': ['warn', 15],
      'max-lines-per-function': ['warn', { max: 200, skipBlankLines: true, skipComments: true }],
    },
  },
);

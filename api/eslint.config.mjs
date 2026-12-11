import tseslint from 'typescript-eslint';
import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import sonarjs from 'eslint-plugin-sonarjs';

const otherApps = {
  regex: '\\.\\./(web|api|worker|admin)/src',
  message: 'Each app is self-contained: do not import from another app folder (ADR 0016).',
};

const layering = [
  {
    group: ['drizzle-orm', 'drizzle-orm/*'],
    message: 'Routes handle HTTP only: query through a repository or service (ADR 0016).',
  },
  {
    regex: '(^|/)db(/|$)',
    message: 'Routes handle HTTP only: query through a repository or service (ADR 0016, ADR 0017).',
  },
];

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'migrations/**'] },
  {
    files: ['src/**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin, 'import-x': importX },
    settings: {
      ...importX.flatConfigs.typescript.settings,
      'import-x/resolver-next': [createTypeScriptImportResolver({ alwaysTryTypes: true, project: './tsconfig.json' })],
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
    files: ['src/routes/**/*.ts'],
    ignores: ['src/**/__tests__/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [otherApps, ...layering] }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/__tests__/**', '**/*.test.{ts,tsx}'],
    plugins: { sonarjs },
    rules: {
      'sonarjs/cognitive-complexity': ['warn', 15],
      'max-lines-per-function': ['warn', { max: 80, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/lib/ai-models.ts', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^claude-/]',
          message: 'Name a tier and read the model from lib/ai-models.ts instead of writing a model ID here.',
        },
        {
          selector: 'TemplateElement[value.raw=/^claude-/]',
          message: 'Name a tier and read the model from lib/ai-models.ts instead of writing a model ID here.',
        },
        {
          selector: 'Literal[value=/^(stripe|flutterwave)$/i]',
          message:
            'Only the adapters in services/payments name a payment provider (ADR 0021). Read the provider from the setting.',
        },
      ],
    },
  },
  {
    files: ['src/services/payments/**/*.ts'],
    ignores: ['src/**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^claude-/]',
          message: 'Name a tier and read the model from lib/ai-models.ts instead of writing a model ID here.',
        },
        {
          selector: 'TemplateElement[value.raw=/^claude-/]',
          message: 'Name a tier and read the model from lib/ai-models.ts instead of writing a model ID here.',
        },
      ],
    },
  },
);

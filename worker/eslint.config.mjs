import tseslint from 'typescript-eslint';
import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import sonarjs from 'eslint-plugin-sonarjs';

const otherApps = {
  regex: '\\.\\./(web|api|worker|admin)/src',
  message: 'Each app is self-contained: do not import from another app folder (ADR 0016).',
};

export default tseslint.config(
  { ignores: ['dist/**', '.next/**', 'node_modules/**', 'next-env.d.ts'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin, 'import-x': importX },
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
      'max-lines-per-function': ['warn', { max: 80, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/lib/whatsapp-linked/baileys-engine.ts', 'src/lib/whatsapp-linked/baileys-media.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            otherApps,
            {
              group: ['@whiskeysockets/*', 'baileys', 'baileys/*'],
              message:
                'The WhatsApp library is used only inside lib/whatsapp-linked/baileys-engine.ts and baileys-media.ts, behind LinkedWhatsAppEngine (ADR 0043).',
            },
          ],
        },
      ],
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
      ],
    },
  },
);

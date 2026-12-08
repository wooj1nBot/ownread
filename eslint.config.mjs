import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import ownread from './tools/eslint/ownread-plugin.mjs';

export default tseslint.config(
  {
    ignores: [
      '.output/**',
      '.wxt/**',
      'dist/**',
      'node_modules/**',
      'public/**',
      'benchmarks/**',
      'tools/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        chrome: 'readonly',
        defineBackground: 'readonly',
        defineContentScript: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    files: [
      'src/entrypoints/popup/**/*.{ts,tsx}',
      'src/entrypoints/options/**/*.{ts,tsx}',
      'src/entrypoints/onboarding/**/*.{ts,tsx}',
      'src/ui/components/**/*.{ts,tsx}',
    ],
    ignores: ['src/ui/components/BrandMark.tsx'],
    plugins: { ownread },
    rules: {
      'ownread/no-hardcoded-color': 'error',
    },
  },
  {
    files: [
      'src/entrypoints/translator.content.ts',
      'src/ui/shadow/**/*.{ts,tsx}',
      'src/core/translator/**/*.{ts,tsx}',
    ],
    plugins: { ownread },
    rules: {
      'ownread/no-csp-unsafe-media': 'error',
    },
  },
  {
    files: ['tests/**/*.{ts,tsx}'],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
);

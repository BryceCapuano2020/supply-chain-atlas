import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import globals from 'globals';
import importX from 'eslint-plugin-import-x';
import jestDom from 'eslint-plugin-jest-dom';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import testingLibrary from 'eslint-plugin-testing-library';
import tseslint from 'typescript-eslint';

/**
 * The feature folders. Each may import from src/data and src/hooks, never from another feature or app/.
 * src/test/feature-folders.node.test.ts reads this list and fails when a folder under src/features is missing.
 */
const FEATURES = ['chain', 'evidence', 'globe', 'illustration', 'journey'];
const APP_PATHS = ['**/app', '**/app/**', '../app', '../app/**', '../../app', '../../app/**'];
const FEATURE_PATHS = [
  '**/features',
  '**/features/**',
  '../features',
  '../features/**',
  '../../features',
  '../../features/**',
];
/** The site chrome and the catalog: peers of app/, so they may not import it, nor a feature's files. */
const PEER_FOLDERS = ['catalog', 'shell'];
const PEER_PATHS = PEER_FOLDERS.flatMap((folder) => [
  `**/${folder}`,
  `**/${folder}/**`,
  `../${folder}`,
  `../${folder}/**`,
  `../../${folder}`,
  `../../${folder}/**`,
]);

const featureBoundaries = FEATURES.map((feature) => ({
  files: [`src/features/${feature}/**/*.{ts,tsx}`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: FEATURES.filter((other) => other !== feature).flatMap((other) => [
              `**/features/${other}`,
              `**/features/${other}/**`,
              `../${other}`,
              `../${other}/**`,
            ]),
            message: 'Features may not import from each other. Shared logic belongs in src/data.',
          },
          {
            group: APP_PATHS,
            message: 'Features may not import from app/. Pass the data in through props.',
          },
          {
            group: PEER_PATHS,
            message:
              'Features may not import from catalog/ or shell/. Pass the data in through props.',
          },
        ],
      },
    ],
  },
}));

const layerBoundaries = {
  files: ['src/data/**/*.{ts,tsx}', 'src/contract/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: [...FEATURE_PATHS, ...APP_PATHS, ...PEER_PATHS],
            message: 'data and contract may not import from features, app, catalog or shell.',
          },
        ],
      },
    ],
  },
};

/**
 * catalog/ and shell/ may import the data and the contract, and a feature only through its index.ts
 * (the illustration's sanitiser is the one case that needs it). They may not import app/.
 */
const peerBoundaries = {
  files: ['src/catalog/**/*.{ts,tsx}', 'src/shell/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: APP_PATHS,
            message: 'catalog and shell are peers of app/. They may not import from it.',
          },
          {
            group: ['**/features/*/**', '../features/*/**', '../../features/*/**'],
            message: 'Import a feature through its index.ts, never a file inside it.',
          },
        ],
      },
    ],
  },
};

export default tseslint.config(
  {
    ignores: ['dist', 'coverage', 'public', 'playwright-report', 'test-results'],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        // Both programs: the app (src, e2e) and the config files, including the Node-side tests.
        project: ['./tsconfig.json', './tsconfig.node.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      globals: { ...globals.browser, ...globals.node },
    },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.{ts,tsx}'],
    ...react.configs.flat.recommended,
    settings: { react: { version: '18.3' } },
  },
  {
    files: ['**/*.{ts,tsx}'],
    ...react.configs.flat['jsx-runtime'],
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'import-x': importX },
    rules: {
      'react/prop-types': 'off',
      'react/jsx-no-target-blank': 'error',
      'react/no-danger': 'error',
      'react/jsx-key': 'error',
      'react/self-closing-comp': 'error',
      'import-x/no-duplicates': 'error',
      'import-x/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index', 'type'],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // A number in a template is never ambiguous. Anything else must be a string.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    files: ['src/**/*.test.{ts,tsx}'],
    ...testingLibrary.configs['flat/react'],
  },
  {
    // These tests assert on markup that has no accessible role: SVG geometry, the data-tier and
    // data-segment marks the design uses, and inline positions. Querying the DOM is the point of them.
    files: [
      'src/features/illustration/ExplodedIllustration.test.tsx',
      'src/features/globe/GlobeView.test.tsx',
      'src/features/evidence/*.test.tsx',
      'src/features/journey/*.test.tsx',
      'src/app/Stage.test.tsx',
      'src/App.test.tsx',
    ],
    rules: {
      'testing-library/no-node-access': 'off',
      'testing-library/no-container': 'off',
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'src/test/**/*.{ts,tsx}'],
    ...jestDom.configs['flat/recommended'],
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      'vitest/expect-expect': 'error',
    },
  },
  ...featureBoundaries,
  layerBoundaries,
  peerBoundaries,
);

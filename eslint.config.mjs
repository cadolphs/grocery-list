import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import jest from 'eslint-plugin-jest';
import functional from 'eslint-plugin-functional';

const noClasses = {
  selector: 'ClassDeclaration, ClassExpression',
  message:
    'No classes (ADR-009): use a factory function, a pure function, or a hook.',
};

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Lenient for now -- tighten incrementally
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  {
    // Tests mock modules and spies by name: jest.spyOn(obj, 'method' as any) and
    // require() after jest.resetModules() are the standard idioms for that.
    files: ['**/*.test.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    // Test hygiene: a focused test silently skips the rest of the file, a test
    // without an assertion passes while proving nothing.
    files: ['**/*.test.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    plugins: { jest },
    rules: {
      'jest/no-focused-tests': 'error',
      'jest/no-disabled-tests': 'warn',
      'jest/valid-expect': 'error',
      'jest/expect-expect': 'error',
    },
  },
  {
    // ADR-009: no classes. The single exception (React error boundary) carries
    // an inline disable with its reason.
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', noClasses],
    },
  },
  {
    // Corner shop design: screens take colours from the theme, never literals.
    // no-restricted-syntax replaces (not merges) options, so repeat noClasses.
    files: ['src/ui/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        noClasses,
        {
          selector: 'Literal[value=/#[0-9A-Fa-f]{3,8}\\b/]',
          message:
            'No hard-coded hex colors in screens: use theme.color (src/ui/theme.ts).',
        },
        {
          // react-native-web reads accessibilityState only for `disabled`, so
          // web announces no checked or selected state; jest cannot tell (#136).
          selector:
            "JSXAttribute[name.name='accessibilityState'] > JSXExpressionContainer > ObjectExpression > Property:not([key.name='disabled'], [key.value='disabled'])",
          message:
            'react-native-web drops accessibilityState except `disabled`: use aria-checked / aria-selected / aria-expanded / aria-busy instead.',
        },
      ],
    },
  },
  {
    // ADR-001-architecture-style-and-paradigm: domain and ports stay free of
    // frameworks and of the layers that depend on them. Tests may wire null
    // adapters.
    files: ['src/domain/**/*.ts', 'src/ports/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/adapters/**',
                '**/auth/**',
                '**/hooks/**',
                '**/ui/**',
                '**/components/**',
                '**/storage/**',
              ],
              message:
                'domain and ports must not import adapters, auth, hooks, or UI (ADR-001-architecture-style-and-paradigm).',
            },
            {
              group: [
                'react',
                'react-*',
                'expo',
                'expo-*',
                'firebase',
                'firebase/*',
                '@react-native-async-storage/*',
              ],
              message:
                'domain and ports must not import frameworks or storage SDKs (ADR-001-architecture-style-and-paradigm).',
            },
          ],
        },
      ],
    },
  },
  {
    // Pure domain modules and ports: no `let`, no loops, no mutating
    // calls on shared data. Local result-building (push right after creating
    // the array) is allowed. Adapters, hooks and UI hold state on purpose.
    files: ['src/domain/**/*.ts', 'src/ports/**/*.ts'],
    // trip.ts and staple-library.ts are stateful stores (closure state plus
    // listeners), so they are exempt.
    ignores: [
      '**/*.test.ts',
      'src/domain/trip.ts',
      'src/domain/staple-library.ts',
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { functional },
    rules: {
      'functional/no-let': 'error',
      'functional/no-loop-statements': 'error',
      'functional/immutable-data': ['error', { ignoreImmediateMutation: true }],
    },
  },
  {
    // Adapters and auth implement ports; they never reach up into hooks or UI.
    files: ['src/adapters/**/*.ts', 'src/auth/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/hooks/**', '**/ui/**', '**/components/**'],
              message:
                'adapters and auth must not import hooks or UI (ADR-001-architecture-style-and-paradigm).',
            },
          ],
        },
      ],
    },
  },
  {
    // scripts/*.mjs run under plain Node (no TypeScript, no bundler), so they
    // get the base recommended rules plus the Node globals they use.
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        AbortSignal: 'readonly',
        setTimeout: 'readonly',
      },
    },
  },
  {
    // Lint runs on git-tracked files plus untracked ones .gitignore allows
    // (package.json "lint"), so gitignored scratch such as .control/ is never
    // linted. docs/ holds prose and history, as in .prettierignore (#106).
    ignores: [
      'docs/',
      'node_modules/',
      'dist/',
      'web/',
      '.stryker-tmp/',
      '.expo/',
      '.claude/worktrees/',
      'babel.config.js',
      'fingerprint.config.js',
      'jest.setup.js',
      'stryker.config.mjs',
    ],
  },
);

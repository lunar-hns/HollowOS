import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['node_modules/**', 'android/**', 'release-dist/**', 'docs/**', 'www/js/vendor/**']
  },

  js.configs.recommended,

  // App (navegador, ES modules)
  {
    files: ['www/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.browser }
    }
  },

  // Service worker (script clássico)
  {
    files: ['www/sw.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'script',
      globals: { ...globals.serviceworker }
    }
  },

  // Scripts de build e testes (Node; os testes e2e também rodam funções no navegador)
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser }
    }
  },

  {
    rules: {
      // Erros reais: variável/função inexistente, código inalcançável, etc. ficam como erro (recommended).
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: false }],
      eqeqeq: ['warn', 'smart'],
      'no-var': 'error',
      'prefer-const': ['warn', { destructuring: 'all' }]
    }
  }
];

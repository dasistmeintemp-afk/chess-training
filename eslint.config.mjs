// ESLint: findet Fehler und Stolperfallen beim Schreiben (npm run lint). Läuft auch in den automatischen Prüfungen.
import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['node_modules/**', 'js/vendor/**', 'engine/**', 'engine-full/**', 'android/**', 'test-results/**', 'playwright-report/**', 'data-sync/**'],
  },
  js.configs.recommended,
  {
    // App (Browser, ES-Module)
    files: ['js/**/*.js', 'sw.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.browser } },
  },
  {
    files: ['sw.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.serviceworker } },
  },
  {
    // Server, Werkzeuge, Tests (Node.js)
    files: ['server/**/*.mjs', 'tools/**/*.mjs', 'tests/**/*.mjs', '*.mjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } },
  },
  {
    // Browser-Code, den Playwright in der Seite ausführt
    files: ['tests/e2e/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    rules: {
      'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      'no-shadow-restricted-names': 'error',
      'no-implicit-globals': 'error',
      'no-throw-literal': 'error',
      'no-self-compare': 'error',
      'no-template-curly-in-string': 'error',
      'no-unmodified-loop-condition': 'error',
      'no-use-before-define': ['error', { functions: false, classes: false, variables: false }],
    },
  },
  {
    // Bausteine laden keine Ansichten (nur app.js setzt die Seiten zusammen)
    files: ['js/*.js'],
    ignores: ['js/app.js'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['./views/*'], message: 'Nur app.js lädt Ansichten.' }] }],
    },
  },
  {
    // Fachlogik bleibt ohne Oberfläche (kein DOM-Baukasten, keine Hinweise/Töne): so lässt sie sich in Node testen
    files: ['js/analysis.js', 'js/explain.js', 'js/game.js', 'js/notation.js', 'js/online.js', 'js/onlinegame.js', 'js/reviewlogic.js', 'js/myrepertoire.js', 'js/editor.js', 'js/puzzles.js', 'js/due.js', 'js/competitions.js', 'js/puzzlestats.js', 'js/statinsights.js', 'js/lessonpractice.js', 'js/leitplan.js', 'js/safetycheck.js', 'js/openingtheory.js', 'js/profile.js', 'js/coachtalk.js', 'js/mistakes.js', 'js/serveranalysis.js', 'js/sync.js', 'js/coach.js', 'js/openings.js', 'js/freeboard.js', 'js/boardhelp.js'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['./ui.js', './components.js', './board.js', './views/*'], message: 'Fachlogik darf keine Oberflächen-Module importieren.' }] }],
    },
  },
];

import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'test-results', 'playwright-report', 'artifacts'] },
  { files: ['src/**/*.{ts,tsx}', 'e2e/**/*.ts'], extends: [js.configs.recommended, ...tseslint.configs.recommended] },
);

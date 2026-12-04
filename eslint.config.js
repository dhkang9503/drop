import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist/**', 'dist-android/**', 'android/**/build/**', 'android/app/src/main/assets/**', 'work/**', 'output/**', 'node_modules/**', 'test-results/**', 'playwright-report/**'] },
  { files: ['**/*.ts'], extends: [js.configs.recommended, ...tseslint.configs.recommended] },
)

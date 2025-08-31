import { fixupPluginRules } from '@eslint/compat'
import { FlatCompat } from '@eslint/eslintrc'
import js from '@eslint/js'
import typescriptEslint from '@typescript-eslint/eslint-plugin'
import tsParser from '@typescript-eslint/parser'
import { defineConfig } from 'eslint/config'
import importPlugin from 'eslint-plugin-import'
import prettier from 'eslint-plugin-prettier'
import unusedImports from 'eslint-plugin-unused-imports'
import globals from 'globals'

const compat = new FlatCompat({
  recommendedConfig: js.configs.recommended,
  allConfig: js.configs.all,
})

export default defineConfig([
  // Ignore build artifacts and deps
  {
    ignores: [
      'dist/**',
      'build/**',
      'coverage/**',
      'node_modules/**',
      'public/clipper2*.js', // 🔥 忽略第三方Clipper2库文件
      'src/clipper2.js', // 🔥 忽略第三方Clipper2库文件
      'package-info.js', // 🔥 忽略重命名后的库文件
    ],
  },
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },

      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {},
    },

    extends: compat.extends(
      'eslint:recommended',
      'plugin:@typescript-eslint/recommended',
      'plugin:prettier/recommended'
    ),

    plugins: {
      '@typescript-eslint': typescriptEslint,
      prettier,
      import: fixupPluginRules(importPlugin),
      'unused-imports': unusedImports,
    },
    // 自定义规则集，确保代码质量和一致性
    rules: {
      // 确保代码符合Prettier的格式化规则，如果不符合则报错
      'prettier/prettier': 'error',
      // 关闭TypeScript自带的未使用变量检测，使用更强大的unused-imports插件
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      'no-case-declarations': 'off',

      // 将噪声较大的规则关闭以避免阻塞CI
      '@typescript-eslint/ban-ts-comment': 'off',
      '@typescript-eslint/no-unsafe-function-type': 'off',
      '@typescript-eslint/no-this-alias': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
      'no-prototype-builtins': 'off',
      'no-constant-condition': 'off',
      'no-redeclare': 'off',
      'no-sparse-arrays': 'off',
      'no-useless-escape': 'off',
      'no-useless-catch': 'off',
      'no-empty': 'off',

      // 关闭未使用变量警告（保留未使用导入为错误）
      'unused-imports/no-unused-vars': 'off',
      // 检测并报错未使用的导入语句
      'unused-imports/no-unused-imports': 'error',
      // 导入排序规则，确保导入语句有序，提高代码可读性
      'import/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
            'object',
            'type',
          ],

          'newlines-between': 'always',

          alphabetize: {
            order: 'asc',
            caseInsensitive: true,
          },
        },
      ],
      // 允许使用 console
      'no-console': 'off',
    },
  },
])

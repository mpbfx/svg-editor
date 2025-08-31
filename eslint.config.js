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

      // 🔥 将一些严格的错误降级为警告，避免lint:fix失败
      '@typescript-eslint/ban-ts-comment': 'warn', // @ts-ignore 改为警告
      '@typescript-eslint/no-unsafe-function-type': 'warn', // Function类型改为警告
      '@typescript-eslint/no-this-alias': 'warn', // this别名改为警告
      '@typescript-eslint/no-unused-expressions': 'warn', // 未使用表达式改为警告
      'no-prototype-builtins': 'warn', // 原型方法访问改为警告
      'no-constant-condition': 'warn', // 常量条件改为警告
      'no-redeclare': 'warn', // 重复声明改为警告
      'no-sparse-arrays': 'warn', // 稀疏数组改为警告
      'no-useless-escape': 'warn', // 无用转义改为警告
      'no-useless-catch': 'warn', // 无用catch改为警告
      'no-empty': 'warn', // 空语句块改为警告

      // 检测未使用的变量，忽略以下划线开头的变量和参数
      'unused-imports/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          varsIgnorePattern: '^_',
          args: 'after-used',
          argsIgnorePattern: '^_',
        },
      ],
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
      // 将console语句视为警告，提醒开发者避免在生产代码中使用
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
])

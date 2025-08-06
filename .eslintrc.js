module.exports = {
  // 定义ESLint运行的环境，确保规则适用于浏览器、ES2021和Node.js环境
  env: {
    browser: true,
    es2021: true,
    node: true,
  },

  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended', 'plugin:prettier/recommended'],

  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint', 'prettier', 'import', 'unused-imports'],
  // 自定义规则集，确保代码质量和一致性
  rules: {
    // 确保代码符合Prettier的格式化规则，如果不符合则报错
    'prettier/prettier': 'error',
    // 关闭TypeScript自带的未使用变量检测，使用更强大的unused-imports插件
    '@typescript-eslint/no-unused-vars': 'off',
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
        groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index', 'object', 'type'],

        'newlines-between': 'always',

        alphabetize: {
          order: 'asc',
          caseInsensitive: true,
        },
      },
    ],
    // 将console语句视为警告，提醒开发者避免在生产代码中使用
    'no-console': 'warn',
  },
}

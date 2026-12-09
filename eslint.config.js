import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'src/**/*', 'local-serial-bridge/**/*']
  },
  firebaseRulesPlugin.configs['flat/recommended']
];

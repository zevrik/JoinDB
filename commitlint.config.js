/** Conventional Commits. Allowed types and scopes are listed in AGENTS.md. */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        'engine',
        'workers',
        'schema',
        'data',
        'theater',
        'index-lab',
        'plan',
        'compare',
        'optimizer',
        'share',
        'tx',
        'normalize',
        'ui',
        'auth',
        'deps',
        'ci',
        'docs',
        'release',
      ],
    ],
  },
}

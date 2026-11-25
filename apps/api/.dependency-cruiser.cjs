module.exports = {
  forbidden: [
    {
      name: 'no-cross-module-internals',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/(?!\\1)[^/]+/(domain|application|infrastructure|presentation)/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'domain-is-pure',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: 'node_modules/(@nestjs|@prisma)' },
    },
    {
      name: 'prisma-not-in-domain-or-application',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/(domain|application)/' },
      to: { path: '^src/shared/database/' },
    },
    {
      name: 'prisma-client-only-in-infrastructure',
      severity: 'error',
      from: {
        path: '^src/(?!generated/)',
        pathNot: '^src/(shared/database|modules/[^/]+/infrastructure)/',
      },
      to: { path: '^src/generated/prisma/' },
    },
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.json' },
    doNotFollow: { path: 'node_modules' },
  },
};

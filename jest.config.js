module.exports = {
  projects: [
    {
      // Logique pure (domaine, base de données) : exécutée sous Node avec node:sqlite.
      displayName: 'domaine',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/src/**/__tests__/**/*.test.ts'],
      // Le stockage de la langue passe par un module natif : la version web se contente de localStorage, absent sous Node.
      moduleNameMapper: { '^\\./stockage$': '<rootDir>/src/i18n/stockage.web.ts' },
      transform: { '^.+\.tsx?$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
    },
  ],
};

module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  clearMocks: true,
  coverageThreshold: {
    global: {
      statements: 80,
      lines: 80
    }
  }
};

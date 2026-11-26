const app = require('./app');
const { port } = require('./config/env');

const server = app.listen(port, () => {
  console.log(`API listening on port ${port}.`);
});

server.on('error', (error) => {
  console.error('Failed to start API server:', error);
  process.exitCode = 1;
});

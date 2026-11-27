const app = require('./app');
const { port } = require('./config/env');

const server = app.listen(port, () => {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'info',
    event: 'server_listening',
    port
  }));
});

server.on('error', (error) => {
  console.error(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'error',
    event: 'server_error',
    error_type: error.name
  }));
  process.exitCode = 1;
});

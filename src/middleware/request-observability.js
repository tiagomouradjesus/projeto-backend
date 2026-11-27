const { incrementHttpRequests } = require('../observability/http-metrics');
const { logHttpRequest } = require('../observability/http-logger');

function requestObservability(req, res, next) {
  incrementHttpRequests();
  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    logHttpRequest(req, res, durationMs);
  });

  next();
}

module.exports = requestObservability;

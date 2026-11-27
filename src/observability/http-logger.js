function getSafeRequestPath(req) {
  if (req.route && typeof req.route.path === 'string') {
    return `${req.baseUrl}${req.route.path}`;
  }
  if (req.baseUrl) {
    return `${req.baseUrl}/*`;
  }
  return '/<unmatched>';
}

function logHttpRequest(req, res, durationMs) {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'info',
    event: 'http_request',
    method: req.method,
    path: getSafeRequestPath(req),
    status: res.statusCode,
    duration_ms: Number(durationMs.toFixed(3))
  }));
}

function logHttpError(req, res) {
  console.error(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'error',
    event: 'http_error',
    method: req.method,
    path: getSafeRequestPath(req),
    status: res.statusCode
  }));
}

module.exports = { getSafeRequestPath, logHttpError, logHttpRequest };

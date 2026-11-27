let httpRequestsTotal = 0;

function incrementHttpRequests() {
  httpRequestsTotal += 1;
}

function renderHttpMetrics() {
  return [
    '# HELP http_requests_total Total number of HTTP requests handled by this process.',
    '# TYPE http_requests_total counter',
    `http_requests_total ${httpRequestsTotal}`,
    ''
  ].join('\n');
}

module.exports = { incrementHttpRequests, renderHttpMetrics };

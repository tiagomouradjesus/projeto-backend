import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

http.setResponseCallback(http.expectedStatuses(200));

export const options = {
  vus: 1,
  duration: '20s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500']
  }
};

export default function () {
  const healthResponse = http.get(`${BASE_URL}/health`);
  check(healthResponse, {
    'GET /health returns 200': (response) => response.status === 200
  });

  const metricsResponse = http.get(`${BASE_URL}/metrics`);
  check(metricsResponse, {
    'GET /metrics returns 200': (response) => response.status === 200
  });
}

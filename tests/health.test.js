const request = require('supertest');
const app = require('../src/app');

describe('GET /health', () => {
  it('returns the API health status', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});

describe('unknown routes', () => {
  it('returns a centralized 404 error response', async () => {
    const response = await request(app).get('/not-found');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        status: 404,
        message: 'Route not found: GET /not-found'
      }
    });
  });
});

const request = require('supertest');
const app = require('../src/app');

describe('HTTP observability', () => {
  let server;

  beforeAll((done) => {
    server = app.listen(0, done);
  });

  afterAll((done) => {
    server.close(done);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('exposes the in-memory HTTP request counter in Prometheus text format', async () => {
    const requestLog = jest.spyOn(console, 'log').mockImplementation(() => {});
    const response = await request(server).get('/metrics');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^text\/plain; .*version=0\.0\.4/);
    expect(response.text).toContain('# TYPE http_requests_total counter');
    expect(JSON.parse(requestLog.mock.calls[0][0])).toMatchObject({
      event: 'http_request',
      method: 'GET',
      path: '/metrics',
      status: 200
    });

    const counter = response.text.match(/^http_requests_total (\d+)$/m);
    expect(counter).not.toBeNull();
    expect(Number(counter[1])).toBeGreaterThanOrEqual(1);
  });

  it('logs structured request and error events without credentials or request data', async () => {
    const requestLog = jest.spyOn(console, 'log').mockImplementation(() => {});
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = await request(server)
      .get('/not-found?access_token=query-secret')
      .set('Authorization', 'Bearer header-secret')
      .set('Cookie', 'session=cookie-secret')
      .send({ password: 'body-secret' });

    expect(response.status).toBe(404);

    const records = [
      ...requestLog.mock.calls,
      ...errorLog.mock.calls
    ].map(([record]) => JSON.parse(record));
    const serializedRecords = JSON.stringify(records);

    expect(records).toEqual(expect.arrayContaining([
      expect.objectContaining({
        timestamp: expect.any(String),
        level: 'info',
        event: 'http_request',
        method: 'GET',
        path: '/<unmatched>',
        status: 404,
        duration_ms: expect.any(Number)
      }),
      expect.objectContaining({
        timestamp: expect.any(String),
        level: 'error',
        event: 'http_error',
        method: 'GET',
        path: '/<unmatched>',
        status: 404
      })
    ]));
    for (const secret of [
      'query-secret',
      'header-secret',
      'cookie-secret',
      'body-secret'
    ]) {
      expect(serializedRecords).not.toContain(secret);
    }
    for (const record of records) {
      expect(record.timestamp).toBe(new Date(record.timestamp).toISOString());
    }
  });
});

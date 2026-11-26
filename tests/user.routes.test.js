process.env.JWT_SECRET = 'test-only-jwt-secret';
process.env.JWT_EXPIRES_IN = '1h';

jest.mock('../src/services/user.service', () => ({
  createUser: jest.fn(),
  deleteUser: jest.fn(),
  findUserByEmail: jest.fn(),
  getUserById: jest.fn(),
  isValidEmail: jest.fn((email) => (
    typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  )),
  updateUser: jest.fn()
}));

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../src/app');
const userService = require('../src/services/user.service');

describe('user routes', () => {
  const safeUser = {
    id: 3,
    firstname: 'Ada',
    surname: 'Lovelace',
    email: 'ada@example.com'
  };
  let passwordHash;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash('secure-password', 4);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('keeps registration public and returns no password or hash', async () => {
    userService.createUser.mockResolvedValue(safeUser);

    const response = await request(app).post('/v1/user').send({
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'ada@example.com',
      password: 'secure-password',
      confirmPassword: 'secure-password'
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual(safeUser);
    expect(response.body).not.toHaveProperty('password');
  });

  it('keeps login public and returns only a JWT', async () => {
    userService.findUserByEmail.mockResolvedValue({
      ...safeUser,
      password: passwordHash
    });

    const response = await request(app).post('/v1/user/token').send({
      email: 'ada@example.com',
      password: 'secure-password'
    });

    expect(response.status).toBe(200);
    expect(Object.keys(response.body)).toEqual(['token']);
    expect(jwt.verify(response.body.token, process.env.JWT_SECRET).sub).toBe('3');
  });

  it('allows the documented public user lookup and never returns the password', async () => {
    userService.getUserById.mockResolvedValue(safeUser);

    const response = await request(app).get('/v1/user/3');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(safeUser);
    expect(response.body).not.toHaveProperty('password');
  });

  it.each(['PUT', 'DELETE'])('rejects %s without a bearer token', async (method) => {
    const response = await request(app)[method.toLowerCase()]('/v1/user/3');
    expect(response.status).toBe(401);
  });

  it('rejects invalid tokens and tokens for another user', async () => {
    const invalid = await request(app)
      .put('/v1/user/3')
      .set('Authorization', 'Bearer invalid-token')
      .send({ firstname: 'Ada', surname: 'Lovelace', email: 'ada@example.com' });
    expect(invalid.status).toBe(401);

    const otherUserToken = jwt.sign({ sub: '4' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const forbidden = await request(app)
      .delete('/v1/user/3')
      .set('Authorization', `Bearer ${otherUserToken}`);
    expect(forbidden.status).toBe(401);
    expect(userService.deleteUser).not.toHaveBeenCalled();
  });

  it('updates and deletes the authenticated user with empty 204 responses', async () => {
    const token = jwt.sign({ sub: '3' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const headers = { Authorization: `Bearer ${token}` };

    const updated = await request(app)
      .put('/v1/user/3')
      .set(headers)
      .send({ firstname: 'Ada', surname: 'Lovelace', email: 'ada@example.com' });
    expect(updated.status).toBe(204);
    expect(updated.text).toBe('');

    const deleted = await request(app)
      .delete('/v1/user/3')
      .set(headers);
    expect(deleted.status).toBe(204);
    expect(deleted.text).toBe('');
  });

  it('returns 404 for a missing user and forwards validation errors', async () => {
    userService.getUserById.mockRejectedValue({
      status: 404,
      message: 'User not found.'
    });
    const missing = await request(app).get('/v1/user/99');
    expect(missing.status).toBe(404);

    userService.createUser.mockRejectedValue({
      status: 400,
      message: 'A valid email is required.'
    });
    const invalid = await request(app).post('/v1/user').send({ email: 'invalid' });
    expect(invalid.status).toBe(400);
  });
});

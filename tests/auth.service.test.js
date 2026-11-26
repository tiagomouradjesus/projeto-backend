process.env.JWT_SECRET = 'test-only-jwt-secret';
process.env.JWT_EXPIRES_IN = '1h';

jest.mock('../src/services/user.service', () => ({
  findUserByEmail: jest.fn(),
  isValidEmail: jest.fn((email) => (
    typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ))
}));

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const userService = require('../src/services/user.service');
const authService = require('../src/services/auth.service');

describe('authentication service', () => {
  let user;

  beforeAll(async () => {
    user = {
      id: 12,
      email: 'ada@example.com',
      password: await bcrypt.hash('secure-password', 4)
    };
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('authenticates a user and returns a verifiable expiring JWT', async () => {
    userService.findUserByEmail.mockResolvedValue(user);

    const token = await authService.login({
      email: 'ada@example.com',
      password: 'secure-password'
    });
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    expect(payload.sub).toBe('12');
    expect(payload.exp).toBeGreaterThan(payload.iat);
  });

  it('rejects unknown users and incorrect passwords with the same response', async () => {
    userService.findUserByEmail.mockResolvedValue(user);
    await expect(authService.login({
      email: 'ada@example.com',
      password: 'wrong-password'
    })).rejects.toMatchObject({ status: 400, message: 'Invalid email or password.' });

    userService.findUserByEmail.mockResolvedValue(null);
    await expect(authService.login({
      email: 'ada@example.com',
      password: 'secure-password'
    })).rejects.toMatchObject({ status: 400, message: 'Invalid email or password.' });
  });

  it('rejects missing or malformed credentials', async () => {
    await expect(authService.login({})).rejects.toMatchObject({ status: 400 });
    await expect(authService.login({
      email: 'invalid',
      password: 'secure-password'
    })).rejects.toMatchObject({ status: 400 });
  });
});

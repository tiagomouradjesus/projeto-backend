jest.mock('../src/models', () => jest.fn());

const bcrypt = require('bcrypt');
const initializeModels = require('../src/models');
const userService = require('../src/services/user.service');

describe('user service', () => {
  const User = {
    create: jest.fn(),
    findByPk: jest.fn(),
    findOne: jest.fn()
  };

  beforeEach(() => {
    jest.clearAllMocks();
    initializeModels.mockReturnValue({ User });
  });

  it('creates a user with a bcrypt hash and returns no password fields', async () => {
    User.findOne.mockResolvedValue(null);
    User.create.mockImplementation(async (fields) => ({ id: 7, ...fields }));

    const result = await userService.createUser({
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'ADA@example.com',
      password: 'secure-password',
      confirmPassword: 'secure-password'
    });

    expect(result).toEqual({
      id: 7,
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'ada@example.com'
    });
    const savedFields = User.create.mock.calls[0][0];
    expect(savedFields.password).not.toBe('secure-password');
    await expect(bcrypt.compare('secure-password', savedFields.password)).resolves.toBe(true);
    expect(savedFields).not.toHaveProperty('confirmPassword');
  });

  it('rejects missing required fields, invalid email, and mismatched password confirmation', async () => {
    await expect(userService.createUser(null)).rejects.toMatchObject({ status: 400 });
    await expect(userService.createUser({
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'not-an-email',
      password: 'password',
      confirmPassword: 'password'
    })).rejects.toMatchObject({ status: 400 });
    await expect(userService.createUser({
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'ada@example.com',
      password: 'password',
      confirmPassword: 'different'
    })).rejects.toMatchObject({ status: 400 });

    expect(User.create).not.toHaveBeenCalled();
  });

  it('rejects an email that is already registered', async () => {
    User.findOne.mockResolvedValue({ id: 3 });

    await expect(userService.createUser({
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'ada@example.com',
      password: 'password',
      confirmPassword: 'password'
    })).rejects.toMatchObject({ status: 400 });

    expect(User.create).not.toHaveBeenCalled();
  });

  it('returns only public user fields when retrieving a user', async () => {
    User.findByPk.mockResolvedValue({
      id: 7,
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'ada@example.com',
      password: 'hash'
    });

    await expect(userService.getUserById('7')).resolves.toEqual({
      id: 7,
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'ada@example.com'
    });
  });

  it('returns 404 for a missing user and updates/deletes existing users', async () => {
    User.findByPk.mockResolvedValueOnce(null);
    await expect(userService.getUserById('7')).rejects.toMatchObject({ status: 404 });

    const user = { id: 7, update: jest.fn(), destroy: jest.fn() };
    User.findByPk.mockResolvedValue(user);
    User.findOne.mockResolvedValue(null);
    await expect(userService.updateUser('7', {
      firstname: 'Ada',
      surname: 'Byron',
      email: 'ada@example.com'
    })).resolves.toBeUndefined();
    expect(user.update).toHaveBeenCalledWith({
      firstname: 'Ada',
      surname: 'Byron',
      email: 'ada@example.com'
    });

    await expect(userService.deleteUser('7')).resolves.toBeUndefined();
    expect(user.destroy).toHaveBeenCalledTimes(1);
  });

  it("rejects updates that would use another user's email", async () => {
    User.findByPk.mockResolvedValue({ id: 7 });
    User.findOne.mockResolvedValue({ id: 9 });

    await expect(userService.updateUser('7', {
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'taken@example.com'
    })).rejects.toMatchObject({ status: 400 });
  });

  it('returns 404 when an update or deletion targets a missing user', async () => {
    User.findByPk.mockResolvedValue(null);

    await expect(userService.updateUser('7', {
      firstname: 'Ada',
      surname: 'Lovelace',
      email: 'ada@example.com'
    })).rejects.toMatchObject({ status: 404 });
    await expect(userService.deleteUser('7')).rejects.toMatchObject({ status: 404 });
  });
});

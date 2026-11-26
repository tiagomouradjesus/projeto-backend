const bcrypt = require('bcrypt');
const getModels = require('./model-registry');

const SALT_ROUNDS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getUserModel() {
  return getModels().User;
}

function createError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function validateObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw createError(400, 'A JSON object is required.');
  }
}

function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_PATTERN.test(email.trim());
}

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function parseUserId(id) {
  if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) {
    throw createError(400, 'User ID must be a positive integer.');
  }

  const parsedId = Number(id);
  if (!Number.isSafeInteger(parsedId)) {
    throw createError(400, 'User ID must be a positive integer.');
  }
  return parsedId;
}

function validateRequiredString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw createError(400, `${field} is required.`);
  }
}

function validateUserFields(payload, includePassword) {
  validateObject(payload);
  validateRequiredString(payload.firstname, 'firstname');
  validateRequiredString(payload.surname, 'surname');
  validateRequiredString(payload.email, 'email');

  if (!isValidEmail(payload.email)) {
    throw createError(400, 'A valid email is required.');
  }

  if (includePassword) {
    validateRequiredString(payload.password, 'password');
  }

  return {
    firstname: payload.firstname.trim(),
    surname: payload.surname.trim(),
    email: normalizeEmail(payload.email)
  };
}

function toSafeUser(user) {
  return {
    id: user.id,
    firstname: user.firstname,
    surname: user.surname,
    email: user.email
  };
}

function isUniqueConstraintError(error) {
  return error && error.name === 'SequelizeUniqueConstraintError';
}

async function createUser(payload) {
  const fields = validateUserFields(payload, true);
  validateRequiredString(payload.confirmPassword, 'confirmPassword');

  if (payload.password !== payload.confirmPassword) {
    throw createError(400, 'Password confirmation does not match.');
  }

  const UserModel = getUserModel();
  const existingUser = await UserModel.findOne({ where: { email: fields.email } });
  if (existingUser) {
    throw createError(400, 'Email is already registered.');
  }

  const password = await bcrypt.hash(payload.password, SALT_ROUNDS);
  try {
    const user = await UserModel.create({ ...fields, password });
    return toSafeUser(user);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw createError(400, 'Email is already registered.');
    }
    throw error;
  }
}

async function findUserByEmail(email) {
  if (!isValidEmail(email)) {
    return null;
  }
  return getUserModel().findOne({ where: { email: normalizeEmail(email) } });
}

async function getUserById(id) {
  const userId = parseUserId(id);
  const user = await getUserModel().findByPk(userId);
  if (!user) {
    throw createError(404, 'User not found.');
  }
  return toSafeUser(user);
}

async function updateUser(id, payload) {
  const userId = parseUserId(id);
  const fields = validateUserFields(payload, false);
  const UserModel = getUserModel();
  const user = await UserModel.findByPk(userId);

  if (!user) {
    throw createError(404, 'User not found.');
  }

  const existingUser = await UserModel.findOne({ where: { email: fields.email } });
  if (existingUser && Number(existingUser.id) !== userId) {
    throw createError(400, 'Email is already registered.');
  }

  try {
    await user.update(fields);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw createError(400, 'Email is already registered.');
    }
    throw error;
  }
}

async function deleteUser(id) {
  const userId = parseUserId(id);
  const user = await getUserModel().findByPk(userId);

  if (!user) {
    throw createError(404, 'User not found.');
  }

  await user.destroy();
}

module.exports = {
  createUser,
  deleteUser,
  findUserByEmail,
  getUserById,
  isValidEmail,
  parseUserId,
  updateUser
};

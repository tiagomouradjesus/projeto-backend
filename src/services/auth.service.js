const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { jwt: jwtConfig } = require('../config/env');
const userService = require('./user.service');

function createError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getJwtConfig() {
  if (!jwtConfig.secret || !jwtConfig.expiresIn) {
    throw new Error('JWT_SECRET and JWT_EXPIRES_IN must be configured.');
  }
  return jwtConfig;
}

async function login(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError(400, 'A JSON object is required.');
  }

  const { email, password } = payload;
  if (!userService.isValidEmail(email) || typeof password !== 'string' || password.length === 0) {
    throw createError(400, 'Email and password are required.');
  }

  const user = await userService.findUserByEmail(email);
  const passwordMatches = user ? await bcrypt.compare(password, user.password) : false;
  if (!passwordMatches) {
    throw createError(400, 'Invalid email or password.');
  }

  const config = getJwtConfig();
  const token = jwt.sign({ sub: String(user.id) }, config.secret, {
    expiresIn: config.expiresIn
  });
  return token;
}

module.exports = { getJwtConfig, login };

const jwt = require('jsonwebtoken');
const { jwt: jwtConfig } = require('../config/env');

function createError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function authenticate(req, res, next) {
  const authorization = req.get('Authorization');
  const match = typeof authorization === 'string'
    ? authorization.match(/^Bearer\s+(\S+)$/i)
    : null;

  if (!match) {
    return next(createError(401, 'Bearer token is required.'));
  }

  if (!jwtConfig.secret) {
    return next(new Error('JWT_SECRET must be configured.'));
  }

  let payload;
  try {
    payload = jwt.verify(match[1], jwtConfig.secret);
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return next(createError(401, 'Bearer token is invalid or expired.'));
    }
    return next(error);
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.sub !== 'string' ||
    !/^[1-9]\d*$/.test(payload.sub) ||
    !Number.isSafeInteger(Number(payload.sub))
  ) {
    return next(createError(401, 'Bearer token is invalid.'));
  }

  req.auth = { userId: Number(payload.sub) };
  return next();
}

function authorizeSelf(req, res, next) {
  if (!req.auth) {
    return next(createError(401, 'Bearer token is required.'));
  }

  const routeId = req.params.id;
  if (
    /^[1-9]\d*$/.test(routeId) &&
    Number.isSafeInteger(Number(routeId)) &&
    Number(routeId) !== req.auth.userId
  ) {
    return next(createError(401, 'You may only modify your own user account.'));
  }

  return next();
}

module.exports = { authenticate, authorizeSelf };

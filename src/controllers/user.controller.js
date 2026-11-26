const authService = require('../services/auth.service');
const userService = require('../services/user.service');

function handle(action) {
  return async (req, res, next) => {
    try {
      await action(req, res);
    } catch (error) {
      next(error);
    }
  };
}

const create = handle(async (req, res) => {
  const user = await userService.createUser(req.body);
  res.status(201).json(user);
});

const issueToken = handle(async (req, res) => {
  const token = await authService.login(req.body);
  res.status(200).json({ token });
});

const getById = handle(async (req, res) => {
  const user = await userService.getUserById(req.params.id);
  res.status(200).json(user);
});

const update = handle(async (req, res) => {
  await userService.updateUser(req.params.id, req.body);
  res.status(204).end();
});

const remove = handle(async (req, res) => {
  await userService.deleteUser(req.params.id);
  res.status(204).end();
});

module.exports = { create, getById, issueToken, remove, update };

const categoryService = require('../services/category.service');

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
  const category = await categoryService.createCategory(req.body);
  res.status(201).json(category);
});

const search = handle(async (req, res) => {
  const result = await categoryService.searchCategories(req.query);
  res.status(200).json(result);
});

const getById = handle(async (req, res) => {
  const category = await categoryService.getCategoryById(req.params.id);
  res.status(200).json(category);
});

const update = handle(async (req, res) => {
  await categoryService.updateCategory(req.params.id, req.body);
  res.status(204).end();
});

const remove = handle(async (req, res) => {
  await categoryService.deleteCategory(req.params.id);
  res.status(204).end();
});

module.exports = { create, getById, remove, search, update };

const productService = require('../services/product.service');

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
  const product = await productService.createProduct(req.body);
  res.status(201).json(product);
});

const search = handle(async (req, res) => {
  const result = await productService.searchProducts(req.query);
  res.status(200).json(result);
});

const getById = handle(async (req, res) => {
  const product = await productService.getProductById(req.params.id);
  res.status(200).json(product);
});

const update = handle(async (req, res) => {
  await productService.updateProduct(req.params.id, req.body);
  res.status(204).end();
});

const remove = handle(async (req, res) => {
  await productService.deleteProduct(req.params.id);
  res.status(204).end();
});

module.exports = { create, getById, remove, search, update };

const express = require('express');
const productController = require('../controllers/product.controller');
const { authenticate } = require('../middleware/authenticate');

const router = express.Router();

router.get('/v1/product/search', productController.search);
router.get('/v1/product/:id', productController.getById);
router.post('/v1/product', authenticate, productController.create);
router.put('/v1/product/:id', authenticate, productController.update);
router.delete('/v1/product/:id', authenticate, productController.remove);

module.exports = router;

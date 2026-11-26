const express = require('express');
const categoryController = require('../controllers/category.controller');
const { authenticate } = require('../middleware/authenticate');

const router = express.Router();

router.get('/v1/category/search', categoryController.search);
router.get('/v1/category/:id', categoryController.getById);
router.post('/v1/category', authenticate, categoryController.create);
router.put('/v1/category/:id', authenticate, categoryController.update);
router.delete('/v1/category/:id', authenticate, categoryController.remove);

module.exports = router;

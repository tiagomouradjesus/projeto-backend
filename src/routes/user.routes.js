const express = require('express');
const userController = require('../controllers/user.controller');
const { authenticate, authorizeSelf } = require('../middleware/authenticate');

const router = express.Router();

router.post('/v1/user', userController.create);
router.post('/v1/user/token', userController.issueToken);
router.get('/v1/user/:id', userController.getById);
router.put('/v1/user/:id', authenticate, authorizeSelf, userController.update);
router.delete('/v1/user/:id', authenticate, authorizeSelf, userController.remove);

module.exports = router;

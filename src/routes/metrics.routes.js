const express = require('express');
const { renderHttpMetrics } = require('../observability/http-metrics');

const router = express.Router();

router.get('/metrics', (req, res) => {
  res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.status(200).send(renderHttpMetrics());
});

module.exports = router;

const express = require('express');
const errorHandler = require('./middleware/error-handler');
const notFoundHandler = require('./middleware/not-found');
const requestObservability = require('./middleware/request-observability');
const healthRoutes = require('./routes/health.routes');
const metricsRoutes = require('./routes/metrics.routes');
const userRoutes = require('./routes/user.routes');
const categoryRoutes = require('./routes/category.routes');
const productRoutes = require('./routes/product.routes');
const imageStorage = require('./services/product-image-storage');

const app = express();

app.set('query parser', 'simple');
app.use(requestObservability);
app.use(express.json({ limit: '10mb' }));
app.use(healthRoutes);
app.use(metricsRoutes);
app.use(userRoutes);
app.use(categoryRoutes);
app.use(productRoutes);
app.use('/media', express.static(imageStorage.getMediaRoot(), {
  dotfiles: 'deny',
  index: false
}));
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;

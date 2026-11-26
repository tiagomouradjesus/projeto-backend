const initializeModels = require('../models');

let models;

function getModels() {
  if (!models) {
    models = initializeModels();
  }
  return models;
}

module.exports = getModels;

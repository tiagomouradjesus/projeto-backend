const { getSequelize } = require('../config/database');
const defineUser = require('./user');
const defineCategory = require('./category');
const defineProduct = require('./product');
const defineProductImage = require('./product-image');
const defineProductOption = require('./product-option');
const defineProductCategory = require('./product-category');

function initializeModels(sequelize = getSequelize()) {
  const User = defineUser(sequelize);
  const Category = defineCategory(sequelize);
  const Product = defineProduct(sequelize);
  const ProductImage = defineProductImage(sequelize);
  const ProductOption = defineProductOption(sequelize);
  const ProductCategory = defineProductCategory(sequelize);

  Product.hasMany(ProductImage, {
    as: 'images',
    foreignKey: 'product_id'
  });
  ProductImage.belongsTo(Product, {
    as: 'product',
    foreignKey: 'product_id'
  });

  Product.hasMany(ProductOption, {
    as: 'options',
    foreignKey: 'product_id'
  });
  ProductOption.belongsTo(Product, {
    as: 'product',
    foreignKey: 'product_id'
  });

  Product.belongsToMany(Category, {
    as: 'categories',
    through: ProductCategory,
    foreignKey: 'product_id',
    otherKey: 'category_id'
  });
  Category.belongsToMany(Product, {
    as: 'products',
    through: ProductCategory,
    foreignKey: 'category_id',
    otherKey: 'product_id'
  });

  return {
    User,
    Category,
    Product,
    ProductImage,
    ProductOption,
    ProductCategory
  };
}

module.exports = initializeModels;

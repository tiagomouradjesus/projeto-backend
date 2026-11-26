const { DataTypes, Model } = require('sequelize');

class ProductCategory extends Model {}

function defineProductCategory(sequelize) {
  ProductCategory.init(
    {
      product_id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        allowNull: false,
        references: {
          model: 'products',
          key: 'id'
        }
      },
      category_id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        allowNull: false,
        references: {
          model: 'categories',
          key: 'id'
        }
      }
    },
    {
      sequelize,
      modelName: 'ProductCategory',
      tableName: 'product_categories',
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      freezeTableName: true
    }
  );

  return ProductCategory;
}

module.exports = defineProductCategory;

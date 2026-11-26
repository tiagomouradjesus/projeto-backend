const mysql2 = require('mysql2');
const { Sequelize } = require('sequelize');
const initializeModels = require('../src/models');

describe('Sequelize models', () => {
  let sequelize;
  let models;

  beforeAll(() => {
    sequelize = new Sequelize('database', 'user', 'password', {
      dialect: 'mysql',
      dialectModule: mysql2,
      logging: false
    });
    models = initializeModels(sequelize);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('initializes all six models without a MySQL connection', () => {
    expect(Object.keys(models).sort()).toEqual([
      'Category',
      'Product',
      'ProductCategory',
      'ProductImage',
      'ProductOption',
      'User'
    ]);

    for (const model of Object.values(models)) {
      expect(model.sequelize).toBe(sequelize);
    }
  });

  it('defines the requested attributes and types', () => {
    const expectedAttributes = {
      User: {
        id: 'INTEGER',
        firstname: 'STRING',
        surname: 'STRING',
        email: 'STRING',
        password: 'STRING',
        created_at: 'DATE',
        updated_at: 'DATE'
      },
      Category: {
        id: 'INTEGER',
        name: 'STRING',
        slug: 'STRING',
        use_in_menu: 'BOOLEAN',
        created_at: 'DATE',
        updated_at: 'DATE'
      },
      Product: {
        id: 'INTEGER',
        enabled: 'BOOLEAN',
        name: 'STRING',
        slug: 'STRING',
        use_in_menu: 'BOOLEAN',
        stock: 'INTEGER',
        description: 'STRING',
        price: 'FLOAT',
        price_with_discount: 'FLOAT',
        created_at: 'DATE',
        updated_at: 'DATE'
      },
      ProductImage: {
        id: 'INTEGER',
        product_id: 'INTEGER',
        enabled: 'BOOLEAN',
        path: 'STRING',
        created_at: 'DATE',
        updated_at: 'DATE'
      },
      ProductOption: {
        id: 'INTEGER',
        product_id: 'INTEGER',
        title: 'STRING',
        shape: 'ENUM',
        radius: 'INTEGER',
        type: 'ENUM',
        values: 'STRING',
        created_at: 'DATE',
        updated_at: 'DATE'
      },
      ProductCategory: {
        product_id: 'INTEGER',
        category_id: 'INTEGER',
        created_at: 'DATE',
        updated_at: 'DATE'
      }
    };

    for (const [modelName, attributes] of Object.entries(expectedAttributes)) {
      const actualAttributes = models[modelName].getAttributes();
      expect(Object.keys(actualAttributes).sort()).toEqual(Object.keys(attributes).sort());

      for (const [attributeName, type] of Object.entries(attributes)) {
        expect(actualAttributes[attributeName].type.key).toBe(type);
      }
    }

    expect(models.User.options.tableName).toBe('users');
    expect(models.Category.options.tableName).toBe('categories');
    expect(models.Product.options.tableName).toBe('products');
    expect(models.ProductImage.options.tableName).toBe('product_images');
    expect(models.ProductOption.options.tableName).toBe('product_options');
    expect(models.ProductCategory.options.tableName).toBe('product_categories');
  });

  it('sets the documented defaults and required fields', () => {
    const attributes = models.Product.getAttributes();
    const categoryAttributes = models.Category.getAttributes();
    const imageAttributes = models.ProductImage.getAttributes();
    const optionAttributes = models.ProductOption.getAttributes();

    expect(categoryAttributes.use_in_menu.defaultValue).toBe(false);
    expect(attributes.enabled.defaultValue).toBe(false);
    expect(attributes.use_in_menu.defaultValue).toBe(false);
    expect(attributes.stock.defaultValue).toBe(0);
    expect(imageAttributes.enabled.defaultValue).toBe(false);
    expect(optionAttributes.shape.defaultValue).toBe('square');
    expect(optionAttributes.radius.defaultValue).toBe(0);
    expect(optionAttributes.type.defaultValue).toBe('text');
    expect(optionAttributes.shape.type.values).toEqual(['square', 'circle']);
    expect(optionAttributes.type.type.values).toEqual(['text', 'color']);
    expect(models.Category.build().use_in_menu).toBe(false);
    expect(models.Product.build().enabled).toBe(false);
    expect(models.Product.build().use_in_menu).toBe(false);
    expect(models.Product.build().stock).toBe(0);
    expect(models.ProductImage.build().enabled).toBe(false);
    expect(
      models.ProductOption.build({ product_id: 1, title: 'Color', values: 'red,blue' })
        .toJSON()
    ).toMatchObject({ shape: 'square', radius: 0, type: 'text' });

    expect(categoryAttributes.use_in_menu.allowNull).toBe(true);
    expect(attributes.enabled.allowNull).toBe(true);
    expect(attributes.use_in_menu.allowNull).toBe(true);
    expect(attributes.stock.allowNull).toBe(true);
    expect(imageAttributes.enabled.allowNull).toBe(true);
    expect(optionAttributes.shape.allowNull).toBe(true);
    expect(optionAttributes.radius.allowNull).toBe(true);
    expect(optionAttributes.type.allowNull).toBe(true);

    for (const name of ['firstname', 'surname', 'email', 'password']) {
      expect(models.User.getAttributes()[name].allowNull).toBe(false);
    }
    for (const name of ['name', 'slug', 'price', 'price_with_discount']) {
      expect(attributes[name].allowNull).toBe(false);
    }
    expect(attributes.description.allowNull).toBe(true);
  });

  it('maps created_at and updated_at timestamps on every model', () => {
    for (const model of Object.values(models)) {
      expect(model.options.timestamps).toBe(true);
      expect(model.options.createdAt).toBe('created_at');
      expect(model.options.updatedAt).toBe('updated_at');
    }
  });

  it('configures Product one-to-many relationships with images and options', () => {
    expect(models.Product.associations.images.associationType).toBe('HasMany');
    expect(models.Product.associations.images.target).toBe(models.ProductImage);
    expect(models.Product.associations.images.foreignKey).toBe('product_id');
    expect(models.ProductImage.associations.product.associationType).toBe('BelongsTo');
    expect(models.ProductImage.associations.product.foreignKey).toBe('product_id');

    expect(models.Product.associations.options.associationType).toBe('HasMany');
    expect(models.Product.associations.options.target).toBe(models.ProductOption);
    expect(models.Product.associations.options.foreignKey).toBe('product_id');
    expect(models.ProductOption.associations.product.associationType).toBe('BelongsTo');
    expect(models.ProductOption.associations.product.foreignKey).toBe('product_id');
  });

  it('configures the Product and Category many-to-many relationship', () => {
    const productCategories = models.Product.associations.categories;
    const categoryProducts = models.Category.associations.products;

    expect(productCategories.associationType).toBe('BelongsToMany');
    expect(productCategories.target).toBe(models.Category);
    expect(productCategories.as).toBe('categories');
    expect(productCategories.foreignKey).toBe('product_id');
    expect(productCategories.otherKey).toBe('category_id');
    expect(productCategories.through.model).toBe(models.ProductCategory);

    expect(categoryProducts.associationType).toBe('BelongsToMany');
    expect(categoryProducts.target).toBe(models.Product);
    expect(categoryProducts.as).toBe('products');
    expect(categoryProducts.foreignKey).toBe('category_id');
    expect(categoryProducts.otherKey).toBe('product_id');
    expect(categoryProducts.through.model).toBe(models.ProductCategory);
  });

  it('declares foreign keys and a composite key on the association table', () => {
    const imageAttributes = models.ProductImage.getAttributes();
    const optionAttributes = models.ProductOption.getAttributes();
    const joinAttributes = models.ProductCategory.getAttributes();

    expect(imageAttributes.product_id.references).toEqual({
      model: 'products',
      key: 'id'
    });
    expect(optionAttributes.product_id.references).toEqual({
      model: 'products',
      key: 'id'
    });
    expect(joinAttributes.product_id.references).toEqual({
      model: 'products',
      key: 'id'
    });
    expect(joinAttributes.category_id.references).toEqual({
      model: 'categories',
      key: 'id'
    });
    expect(joinAttributes.product_id.primaryKey).toBe(true);
    expect(joinAttributes.category_id.primaryKey).toBe(true);
    expect(Object.keys(joinAttributes).sort()).toEqual([
      'category_id',
      'created_at',
      'product_id',
      'updated_at'
    ]);
  });
});

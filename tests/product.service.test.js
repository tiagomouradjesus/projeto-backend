jest.mock('../src/services/model-registry', () => jest.fn());
jest.mock('../src/services/product-image-storage', () => ({
  commitStagedImages: jest.fn(),
  discardStagedImages: jest.fn(),
  mediaUrl: jest.fn((filePath) => `/media/${filePath}`),
  removeStoredImages: jest.fn(),
  resolveMediaReference: jest.fn(),
  stageImages: jest.fn()
}));

const { Op } = require('sequelize');
const getModels = require('../src/services/model-registry');
const imageStorage = require('../src/services/product-image-storage');
const productService = require('../src/services/product.service');

describe('product service', () => {
  const transaction = {};
  const models = {
    Category: { findAll: jest.fn() },
    Product: {
      create: jest.fn(),
      findAndCountAll: jest.fn(),
      findByPk: jest.fn(),
      sequelize: { transaction: jest.fn() }
    },
    ProductCategory: {
      destroy: jest.fn(),
      findAll: jest.fn()
    },
    ProductImage: {
      create: jest.fn(),
      destroy: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn()
    },
    ProductOption: {
      create: jest.fn(),
      destroy: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn()
    }
  };

  beforeEach(() => {
    jest.clearAllMocks();
    getModels.mockReturnValue(models);
    models.Product.sequelize.transaction.mockImplementation((callback) => callback(transaction));
    imageStorage.stageImages.mockResolvedValue([]);
    imageStorage.resolveMediaReference.mockResolvedValue('products/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png');
  });

  it('applies text, category, price, option, projection, and pagination filters', async () => {
    models.ProductCategory.findAll.mockResolvedValue([{ product_id: 5 }, { product_id: 8 }]);
    models.ProductOption.findAll.mockResolvedValue([{ product_id: 8 }]);
    models.Product.findAndCountAll.mockResolvedValue({
      count: 1,
      rows: [{
        toJSON: () => ({
          name: 'Running shoe',
          price: 150,
          images: [{ id: 2, path: 'products/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png' }]
        })
      }]
    });

    const result = await productService.searchProducts({
      limit: '30',
      page: '2',
      fields: 'name,images,price',
      match: 'shoe',
      category_ids: '1,2',
      'price-range': '100-200',
      'option[45]': 'GG,PP'
    });

    expect(result).toEqual({
      data: [{
        name: 'Running shoe',
        price: 150,
        images: [{
          id: 2,
          content: '/media/products/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png'
        }]
      }],
      total: 1,
      limit: 30,
      page: 2
    });
    expect(models.Product.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
      limit: 30,
      offset: 30,
      attributes: ['name', 'price'],
      distinct: true
    }));
    const query = models.Product.findAndCountAll.mock.calls[0][0];
    expect(query.where.price[Op.between]).toEqual([100, 200]);
    expect(query.where.id[Op.in]).toEqual([8]);
    expect(query.where[Op.or][0].name[Op.like]).toBe('%shoe%');
    expect(models.ProductOption.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 45 })
    }));
  });

  it('supports limit=-1 and rejects malformed search filters', async () => {
    models.Product.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });
    await expect(productService.searchProducts({ limit: '-1', page: 'ignored' }))
      .resolves.toMatchObject({ total: 0, limit: -1, page: 1 });
    expect(models.Product.findAndCountAll.mock.calls[0][0]).not.toHaveProperty('limit');

    await expect(productService.searchProducts({ 'price-range': '200-100' }))
      .rejects.toMatchObject({ status: 400 });
    await expect(productService.searchProducts({ category_ids: '1,nope' }))
      .rejects.toMatchObject({ status: 400 });
    await expect(productService.searchProducts({ fields: 'password' }))
      .rejects.toMatchObject({ status: 400 });
    await expect(productService.searchProducts({ 'option[0]': 'Large' }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('creates a product with category, image, and normalized option associations in a transaction', async () => {
    const product = { id: 51, setCategories: jest.fn() };
    const createdProduct = {
      toJSON: () => ({
        id: 51,
        name: 'Sneaker',
        slug: 'sneaker',
        price: 99,
        price_with_discount: 79,
        categories: [{ id: 4 }],
        images: [{ id: 10, path: 'products/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png' }],
        options: [{
          id: 15,
          title: 'Size',
          shape: 'square',
          radius: 0,
          type: 'text',
          values: 'S,M,L'
        }]
      })
    };
    models.Category.findAll.mockResolvedValue([{ id: 4 }]);
    models.Product.create.mockResolvedValue(product);
    models.Product.findByPk.mockResolvedValue(createdProduct);
    models.ProductImage.create.mockResolvedValue({});
    models.ProductOption.create.mockResolvedValue({});
    imageStorage.stageImages.mockResolvedValue([{
      path: 'products/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png',
      temporaryPath: 'staged',
      finalPath: 'final'
    }]);

    const result = await productService.createProduct({
      name: 'Sneaker',
      slug: 'sneaker',
      price: 99,
      price_with_discount: 79,
      category_ids: [4],
      images: [{ type: 'image/png', content: 'base64-image' }],
      options: [{
        title: 'Size',
        radius: '4px',
        values: ['S', 'M', 'L']
      }]
    });

    expect(models.Product.create).toHaveBeenCalledWith({
      name: 'Sneaker',
      slug: 'sneaker',
      price: 99,
      price_with_discount: 79
    }, { transaction });
    expect(product.setCategories).toHaveBeenCalledWith([4], { transaction });
    expect(models.ProductImage.create).toHaveBeenCalledWith({
      product_id: 51,
      path: 'products/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png'
    }, { transaction });
    expect(models.ProductOption.create).toHaveBeenCalledWith({
      title: 'Size',
      values: 'S,M,L',
      radius: 4,
      product_id: 51
    }, { transaction });
    expect(imageStorage.commitStagedImages).toHaveBeenCalled();
    expect(result.category_ids).toEqual([4]);
    expect(result.options[0].values).toEqual(['S', 'M', 'L']);
  });

  it('rolls back product creation when a referenced category is missing', async () => {
    models.Category.findAll.mockResolvedValue([]);

    await expect(productService.createProduct({
      name: 'Sneaker',
      slug: 'sneaker',
      price: 99,
      price_with_discount: 79,
      category_ids: [4]
    })).rejects.toMatchObject({ status: 400 });

    expect(models.Product.create).not.toHaveBeenCalled();
    expect(imageStorage.discardStagedImages).toHaveBeenCalledWith([]);
  });

  it('updates and removes image and option records transactionally', async () => {
    const product = { update: jest.fn(), setCategories: jest.fn() };
    const imageToUpdate = {
      path: 'products/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png',
      update: jest.fn(),
      destroy: jest.fn()
    };
    const imageToDelete = {
      path: 'products/cccccccccccccccccccccccccccccccc.png',
      update: jest.fn(),
      destroy: jest.fn()
    };
    const optionToUpdate = { update: jest.fn(), destroy: jest.fn() };
    const optionToDelete = { update: jest.fn(), destroy: jest.fn() };
    models.Product.findByPk.mockResolvedValue(product);
    models.ProductImage.findOne
      .mockResolvedValueOnce(imageToUpdate)
      .mockResolvedValueOnce(imageToDelete)
      .mockResolvedValue(null);
    models.ProductOption.findOne
      .mockResolvedValueOnce(optionToUpdate)
      .mockResolvedValueOnce(optionToDelete);
    imageStorage.stageImages.mockResolvedValue([{
      path: 'products/dddddddddddddddddddddddddddddddd.png',
      temporaryPath: 'staged',
      finalPath: 'final'
    }]);

    await expect(productService.updateProduct('51', {
      images: [
        { id: 1, type: 'image/png', content: 'base64-image', enabled: false },
        { id: 2, deleted: true }
      ],
      options: [
        { id: 3, radius: '10px', value: ['42/43', '44/45'] },
        { id: 4, deleted: true },
        { title: 'Material', values: ['Cotton', 'Linen'] }
      ]
    })).resolves.toBeUndefined();

    expect(imageToUpdate.update).toHaveBeenCalledWith({
      enabled: false,
      path: 'products/dddddddddddddddddddddddddddddddd.png'
    }, { transaction });
    expect(imageToDelete.destroy).toHaveBeenCalledWith({ transaction });
    expect(optionToUpdate.update).toHaveBeenCalledWith({
      radius: 10,
      values: '42/43,44/45'
    }, { transaction });
    expect(optionToDelete.destroy).toHaveBeenCalledWith({ transaction });
    expect(models.ProductOption.create).toHaveBeenCalledWith({
      title: 'Material',
      values: 'Cotton,Linen',
      product_id: 51
    }, { transaction });
    expect(imageStorage.removeStoredImages).toHaveBeenCalledWith([
      'products/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png'
    ]);
  });

  it('returns 404 for missing products and deletes their associations transactionally', async () => {
    models.Product.findByPk.mockResolvedValueOnce(null);
    await expect(productService.getProductById('99')).rejects.toMatchObject({ status: 404 });

    const product = { destroy: jest.fn() };
    models.Product.findByPk.mockResolvedValue(product);
    models.ProductImage.findAll.mockResolvedValue([]);
    await expect(productService.deleteProduct('51')).resolves.toBeUndefined();
    expect(models.ProductImage.destroy).toHaveBeenCalledWith({
      where: { product_id: 51 },
      transaction
    });
    expect(models.ProductOption.destroy).toHaveBeenCalledWith({
      where: { product_id: 51 },
      transaction
    });
    expect(models.ProductCategory.destroy).toHaveBeenCalledWith({
      where: { product_id: 51 },
      transaction
    });
    expect(product.destroy).toHaveBeenCalledWith({ transaction });
  });
});

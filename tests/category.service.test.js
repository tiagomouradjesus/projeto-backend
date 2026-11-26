jest.mock('../src/services/model-registry', () => jest.fn());

const getModels = require('../src/services/model-registry');
const categoryService = require('../src/services/category.service');

describe('category service', () => {
  const transaction = {};
  const Category = {
    create: jest.fn(),
    findAndCountAll: jest.fn(),
    findByPk: jest.fn(),
    sequelize: {
      transaction: jest.fn()
    }
  };
  const ProductCategory = { destroy: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    getModels.mockReturnValue({ Category, ProductCategory });
    Category.sequelize.transaction.mockImplementation((callback) => callback(transaction));
  });

  it('creates a category with trimmed required fields', async () => {
    Category.create.mockResolvedValue({
      toJSON: () => ({ id: 2, name: 'Shoes', slug: 'shoes', use_in_menu: true })
    });

    await expect(categoryService.createCategory({
      name: ' Shoes ',
      slug: ' shoes ',
      use_in_menu: true
    })).resolves.toEqual({
      id: 2,
      name: 'Shoes',
      slug: 'shoes',
      use_in_menu: true
    });
    expect(Category.create).toHaveBeenCalledWith({
      name: 'Shoes',
      slug: 'shoes',
      use_in_menu: true
    });
  });

  it('validates required fields and menu values', async () => {
    await expect(categoryService.createCategory({ name: 'Shoes' }))
      .rejects.toMatchObject({ status: 400 });
    await expect(categoryService.createCategory({
      name: 'Shoes',
      slug: 'shoes',
      use_in_menu: 'true'
    })).rejects.toMatchObject({ status: 400 });
    expect(Category.create).not.toHaveBeenCalled();
  });

  it('filters by menu visibility and applies fields, limit, and page', async () => {
    Category.findAndCountAll.mockResolvedValue({
      rows: [{ toJSON: () => ({ name: 'Shoes', slug: 'shoes' }) }],
      count: 13
    });

    await expect(categoryService.searchCategories({
      limit: '12',
      page: '2',
      fields: 'name,slug',
      use_in_menu: 'true'
    })).resolves.toEqual({
      data: [{ name: 'Shoes', slug: 'shoes' }],
      total: 13,
      limit: 12,
      page: 2
    });
    expect(Category.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
      attributes: ['name', 'slug'],
      limit: 12,
      offset: 12,
      where: { use_in_menu: true }
    }));
  });

  it('supports all-results mode and rejects invalid pagination or field names', async () => {
    Category.findAndCountAll.mockResolvedValue({ rows: [], count: 0 });
    await categoryService.searchCategories({ limit: '-1', page: 'invalid' });
    expect(Category.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
      attributes: ['id', 'name', 'slug', 'use_in_menu'],
      where: {}
    }));
    expect(Category.findAndCountAll.mock.calls[0][0]).not.toHaveProperty('limit');

    await expect(categoryService.searchCategories({ limit: '0' }))
      .rejects.toMatchObject({ status: 400 });
    await expect(categoryService.searchCategories({ fields: 'password' }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('rejects an invalid category ID before loading database models', async () => {
    await expect(categoryService.getCategoryById('not-an-id'))
      .rejects.toMatchObject({ status: 400 });
    expect(getModels).not.toHaveBeenCalled();
  });

  it('gets, updates, and deletes categories with the documented not-found behavior', async () => {
    const category = {
      update: jest.fn(),
      destroy: jest.fn(),
      toJSON: () => ({ id: 4, name: 'Shoes', slug: 'shoes', use_in_menu: false })
    };
    Category.findByPk.mockResolvedValueOnce(category);
    await expect(categoryService.getCategoryById('4')).resolves.toEqual(category.toJSON());

    Category.findByPk.mockResolvedValueOnce(category);
    await expect(categoryService.updateCategory('4', {
      name: ' Sneakers ',
      slug: 'sneakers'
    })).resolves.toBeUndefined();
    expect(category.update).toHaveBeenCalledWith({ name: 'Sneakers', slug: 'sneakers' });

    Category.findByPk.mockResolvedValueOnce(null);
    await expect(categoryService.getCategoryById('99')).rejects.toMatchObject({ status: 404 });

    Category.findByPk.mockResolvedValueOnce(category);
    await expect(categoryService.deleteCategory('4')).resolves.toBeUndefined();
    expect(ProductCategory.destroy).toHaveBeenCalledWith({
      where: { category_id: 4 },
      transaction
    });
    expect(category.destroy).toHaveBeenCalledWith({ transaction });
  });
});

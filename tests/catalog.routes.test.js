process.env.JWT_SECRET = 'test-only-jwt-secret';
process.env.JWT_EXPIRES_IN = '1h';

jest.mock('../src/services/category.service', () => ({
  createCategory: jest.fn(),
  deleteCategory: jest.fn(),
  getCategoryById: jest.fn(),
  searchCategories: jest.fn(),
  updateCategory: jest.fn()
}));
jest.mock('../src/services/product.service', () => ({
  createProduct: jest.fn(),
  deleteProduct: jest.fn(),
  getProductById: jest.fn(),
  searchProducts: jest.fn(),
  updateProduct: jest.fn()
}));

const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../src/app');
const categoryService = require('../src/services/category.service');
const productService = require('../src/services/product.service');

describe('category and product routes', () => {
  const token = jwt.sign({ sub: '1' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const authorization = { Authorization: `Bearer ${token}` };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns category and product search results with 200', async () => {
    categoryService.searchCategories.mockResolvedValue({
      data: [{ id: 1, name: 'Shoes', slug: 'shoes', use_in_menu: true }],
      total: 1,
      limit: 12,
      page: 1
    });
    productService.searchProducts.mockResolvedValue({
      data: [{ id: 5, name: 'Sneaker', price: 99 }],
      total: 1,
      limit: 12,
      page: 1
    });

    const categories = await request(app)
      .get('/v1/category/search')
      .query({ fields: 'name,slug', use_in_menu: 'true', limit: '12', page: '1' });
    const products = await request(app)
      .get('/v1/product/search')
      .query({ match: 'shoe', category_ids: '1,2', 'price-range': '50-150' });

    expect(categories.status).toBe(200);
    expect(categories.body.data[0].name).toBe('Shoes');
    expect(categoryService.searchCategories).toHaveBeenCalledWith(expect.objectContaining({
      use_in_menu: 'true'
    }));
    expect(products.status).toBe(200);
    expect(products.body.data[0].name).toBe('Sneaker');
  });

  it('preserves indexed option IDs in the documented product search query', async () => {
    productService.searchProducts.mockResolvedValue({
      data: [],
      total: 0,
      limit: 12,
      page: 1
    });

    const response = await request(app)
      .get('/v1/product/search')
      .query({ 'option[45]': 'GG,PP' });

    expect(response.status).toBe(200);
    expect(productService.searchProducts).toHaveBeenCalledWith(
      expect.objectContaining({ 'option[45]': 'GG,PP' })
    );
  });

  it('returns individual resources and propagates 404 responses', async () => {
    categoryService.getCategoryById.mockResolvedValue({ id: 1, name: 'Shoes', slug: 'shoes' });
    productService.getProductById.mockRejectedValue({
      status: 404,
      message: 'Product not found.'
    });

    const category = await request(app).get('/v1/category/1');
    const missingProduct = await request(app).get('/v1/product/99');
    expect(category.status).toBe(200);
    expect(category.body.id).toBe(1);
    expect(missingProduct.status).toBe(404);
  });

  it('requires a valid JWT for category and product writes', async () => {
    const unauthenticatedCategory = await request(app)
      .post('/v1/category')
      .send({ name: 'Shoes', slug: 'shoes' });
    const invalidProduct = await request(app)
      .post('/v1/product')
      .set('Authorization', 'Bearer invalid')
      .send({ name: 'Sneaker' });

    expect(unauthenticatedCategory.status).toBe(401);
    expect(invalidProduct.status).toBe(401);
    expect(categoryService.createCategory).not.toHaveBeenCalled();
    expect(productService.createProduct).not.toHaveBeenCalled();
  });

  it('creates categories and products with 201 when authenticated', async () => {
    categoryService.createCategory.mockResolvedValue({ id: 1, name: 'Shoes', slug: 'shoes' });
    productService.createProduct.mockResolvedValue({ id: 5, name: 'Sneaker' });

    const category = await request(app)
      .post('/v1/category')
      .set(authorization)
      .send({ name: 'Shoes', slug: 'shoes' });
    const product = await request(app)
      .post('/v1/product')
      .set(authorization)
      .send({ name: 'Sneaker', slug: 'sneaker', price: 99, price_with_discount: 79 });

    expect(category.status).toBe(201);
    expect(product.status).toBe(201);
  });

  it('updates and deletes categories and products with empty 204 responses', async () => {
    const categoryUpdate = await request(app)
      .put('/v1/category/1')
      .set(authorization)
      .send({ name: 'Shoes', slug: 'shoes' });
    const categoryDelete = await request(app)
      .delete('/v1/category/1')
      .set(authorization);
    const productUpdate = await request(app)
      .put('/v1/product/5')
      .set(authorization)
      .send({ price: 99 });
    const productDelete = await request(app)
      .delete('/v1/product/5')
      .set(authorization);

    for (const response of [categoryUpdate, categoryDelete, productUpdate, productDelete]) {
      expect(response.status).toBe(204);
      expect(response.text).toBe('');
    }
  });
});

jest.mock('../src/services/model-registry', () => jest.fn());

const request = require('supertest');
const app = require('../src/app');
const getModels = require('../src/services/model-registry');

describe('GET /v1/category/search HTTP integration (persistence boundary mocked)', () => {
  let server;
  const categoryModel = {
    findAndCountAll: jest.fn()
  };

  beforeAll((done) => {
    server = app.listen(0, done);
  });

  afterAll((done) => {
    server.close(done);
  });

  beforeEach(() => {
    categoryModel.findAndCountAll.mockResolvedValue({
      rows: [{
        toJSON: () => ({
          id: 7,
          name: 'Footwear',
          slug: 'footwear',
          use_in_menu: true
        })
      }],
      count: 11
    });
    getModels.mockReturnValue({ Category: categoryModel });
  });

  it('returns filtered categories and pagination through the real HTTP stack', async () => {
    const response = await request(server)
      .get('/v1/category/search')
      .query({ use_in_menu: 'true', limit: '5', page: '2' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [{
        id: 7,
        name: 'Footwear',
        slug: 'footwear',
        use_in_menu: true
      }],
      total: 11,
      limit: 5,
      page: 2
    });
    expect(categoryModel.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
      limit: 5,
      offset: 5,
      where: { use_in_menu: true }
    }));
  });
});

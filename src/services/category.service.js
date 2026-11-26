const getModels = require('./model-registry');

const CATEGORY_FIELDS = ['id', 'name', 'slug', 'use_in_menu'];
const DEFAULT_PAGE_SIZE = 12;

function createError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function requireObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw createError(400, 'A JSON object is required.');
  }
}

function validateNameAndSlug(payload) {
  requireObject(payload);
  for (const field of ['name', 'slug']) {
    if (
      typeof payload[field] !== 'string' ||
      payload[field].trim() === '' ||
      payload[field].trim().length > 255
    ) {
      throw createError(400, `${field} must contain between 1 and 255 characters.`);
    }
  }

  if (payload.use_in_menu !== undefined && typeof payload.use_in_menu !== 'boolean') {
    throw createError(400, 'use_in_menu must be a boolean.');
  }
}

function parseId(id) {
  if (
    typeof id !== 'string' ||
    !/^[1-9]\d*$/.test(id) ||
    !Number.isSafeInteger(Number(id)) ||
    Number(id) > 2147483647
  ) {
    throw createError(400, 'Category ID must be a positive integer.');
  }
  return Number(id);
}

function parsePagination(query) {
  const limitValue = query.limit === undefined ? String(DEFAULT_PAGE_SIZE) : query.limit;
  if (typeof limitValue !== 'string' || !/^(?:-1|[1-9]\d*)$/.test(limitValue)) {
    throw createError(400, 'limit must be a positive integer or -1.');
  }

  const limit = Number(limitValue);
  if (!Number.isSafeInteger(limit)) {
    throw createError(400, 'limit is outside the supported range.');
  }
  if (limit === -1) {
    return { limit, page: 1, options: {} };
  }

  const pageValue = query.page === undefined ? '1' : query.page;
  if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue)) {
    throw createError(400, 'page must be a positive integer.');
  }
  const page = Number(pageValue);
  const offset = (page - 1) * limit;
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(offset)) {
    throw createError(400, 'page is outside the supported range.');
  }
  return { limit, page, options: { limit, offset } };
}

function parseFields(value) {
  if (value === undefined) {
    return CATEGORY_FIELDS;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    throw createError(400, 'fields must be a comma-separated list.');
  }
  const fields = [...new Set(value.split(',').map((field) => field.trim()))];
  if (fields.some((field) => !CATEGORY_FIELDS.includes(field))) {
    throw createError(400, 'fields contains an unsupported category field.');
  }
  return fields;
}

function parseMenuFilter(value) {
  if (value === undefined) {
    return undefined;
  }
  if (value === 'true' || value === '1') {
    return true;
  }
  if (value === 'false' || value === '0') {
    return false;
  }
  throw createError(400, 'use_in_menu must be true or false.');
}

function serialize(category) {
  const row = category.toJSON ? category.toJSON() : category;
  return Object.fromEntries(
    CATEGORY_FIELDS.filter((field) => row[field] !== undefined)
      .map((field) => [field, row[field]])
  );
}

async function createCategory(payload) {
  validateNameAndSlug(payload);
  const fields = {
    name: payload.name.trim(),
    slug: payload.slug.trim()
  };
  if (payload.use_in_menu !== undefined) {
    fields.use_in_menu = payload.use_in_menu;
  }

  const category = await getModels().Category.create(fields);
  return serialize(category);
}

async function searchCategories(query) {
  const { limit, page, options } = parsePagination(query);
  const attributes = parseFields(query.fields);
  const useInMenu = parseMenuFilter(query.use_in_menu);
  const where = useInMenu === undefined ? {} : { use_in_menu: useInMenu };
  const result = await getModels().Category.findAndCountAll({
    ...options,
    attributes,
    where,
    order: [['id', 'ASC']]
  });

  return {
    data: result.rows.map(serialize),
    total: result.count,
    limit,
    page
  };
}

async function getCategoryById(id) {
  const categoryId = parseId(id);
  const category = await getModels().Category.findByPk(categoryId);
  if (!category) {
    throw createError(404, 'Category not found.');
  }
  return serialize(category);
}

async function updateCategory(id, payload) {
  const categoryId = parseId(id);
  validateNameAndSlug(payload);
  const category = await getModels().Category.findByPk(categoryId);
  if (!category) {
    throw createError(404, 'Category not found.');
  }

  const fields = { name: payload.name.trim(), slug: payload.slug.trim() };
  if (payload.use_in_menu !== undefined) {
    fields.use_in_menu = payload.use_in_menu;
  }
  await category.update(fields);
}

async function deleteCategory(id) {
  const categoryId = parseId(id);
  const { Category, ProductCategory } = getModels();
  const sequelize = Category.sequelize;

  await sequelize.transaction(async (transaction) => {
    const category = await Category.findByPk(categoryId, { transaction });
    if (!category) {
      throw createError(404, 'Category not found.');
    }
    await ProductCategory.destroy({
      where: { category_id: categoryId },
      transaction
    });
    await category.destroy({ transaction });
  });
}

module.exports = {
  createCategory,
  deleteCategory,
  getCategoryById,
  parseFields,
  parsePagination,
  searchCategories,
  updateCategory
};

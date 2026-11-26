const { Op, Sequelize } = require('sequelize');
const getModels = require('./model-registry');
const imageStorage = require('./product-image-storage');

const SCALAR_FIELDS = [
  'id',
  'enabled',
  'name',
  'slug',
  'use_in_menu',
  'stock',
  'description',
  'price',
  'price_with_discount'
];
const RELATION_FIELDS = ['category_ids', 'images', 'options'];
const PRODUCT_FIELDS = [...SCALAR_FIELDS, ...RELATION_FIELDS];
const MAX_INTEGER = 2147483647;
const MAX_FLOAT = 3.402823466e38;
const DEFAULT_PRODUCT_FIELDS = [
  'id',
  'enabled',
  'name',
  'slug',
  'stock',
  'description',
  'price',
  'price_with_discount',
  'category_ids',
  'images',
  'options'
];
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

function parseId(id, label) {
  if (
    typeof id !== 'string' ||
    !/^[1-9]\d*$/.test(id) ||
    !Number.isSafeInteger(Number(id)) ||
    Number(id) > MAX_INTEGER
  ) {
    throw createError(400, `${label} must be a positive integer.`);
  }
  return Number(id);
}

function positiveInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_INTEGER) {
    throw createError(400, `${label} must be a positive integer.`);
  }
  return value;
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
    return DEFAULT_PRODUCT_FIELDS;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    throw createError(400, 'fields must be a comma-separated list.');
  }
  const fields = [...new Set(value.split(',').map((field) => field.trim()))];
  if (fields.some((field) => !PRODUCT_FIELDS.includes(field))) {
    throw createError(400, 'fields contains an unsupported product field.');
  }
  return fields;
}

function parseCategoryIds(value) {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    throw createError(400, 'category_ids must be a comma-separated list of IDs.');
  }
  const ids = value.split(',').map((id) => {
    if (
      !/^[1-9]\d*$/.test(id) ||
      !Number.isSafeInteger(Number(id)) ||
      Number(id) > MAX_INTEGER
    ) {
      throw createError(400, 'category_ids must contain positive integer IDs.');
    }
    return Number(id);
  });
  return [...new Set(ids)];
}

function parsePriceRange(value) {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw createError(400, 'price-range must use the format min-max.');
  }
  const match = value.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
  if (!match) {
    throw createError(400, 'price-range must use the format min-max.');
  }
  const minimum = Number(match[1]);
  const maximum = Number(match[2]);
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum > maximum) {
    throw createError(400, 'price-range must contain a valid minimum and maximum.');
  }
  return [minimum, maximum];
}

function parseOptionFilters(query) {
  const rawFilters = [];
  if (query.option !== undefined) {
    if (!query.option || typeof query.option !== 'object' || Array.isArray(query.option)) {
      throw createError(400, 'option filters must be indexed by option ID.');
    }
    rawFilters.push(...Object.entries(query.option));
  }
  for (const [key, value] of Object.entries(query)) {
    const match = key.match(/^option\[(\d+)\]$/);
    if (match) {
      rawFilters.push([match[1], value]);
    }
  }

  const filters = new Map();
  for (const [idValue, value] of rawFilters) {
    if (
      !/^[1-9]\d*$/.test(idValue) ||
      !Number.isSafeInteger(Number(idValue)) ||
      Number(idValue) > MAX_INTEGER
    ) {
      throw createError(400, 'option filter IDs must be positive integers.');
    }
    const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
    if (
      values.length === 0 ||
      values.some((item) => typeof item !== 'string' || item.trim() === '' || item.includes(','))
    ) {
      throw createError(400, 'option filter values must be non-empty comma-separated strings.');
    }
    filters.set(Number(idValue), [...new Set(values.map((item) => item.trim()))]);
  }
  return [...filters].map(([id, values]) => ({ id, values }));
}

function parseProductIdArray(value) {
  if (!Array.isArray(value)) {
    throw createError(400, 'category_ids must be an array.');
  }
  const ids = value.map((id) => positiveInteger(id, 'category_ids entries'));
  return [...new Set(ids)];
}

function validateProductFields(payload, partial) {
  requireObject(payload);
  const fields = {};
  for (const field of ['name', 'slug']) {
    if (payload[field] === undefined && partial) {
      continue;
    }
    if (
      typeof payload[field] !== 'string' ||
      payload[field].trim() === '' ||
      payload[field].trim().length > 255
    ) {
      throw createError(400, `${field} is required.`);
    }
    fields[field] = payload[field].trim();
  }

  for (const field of ['price', 'price_with_discount']) {
    if (payload[field] === undefined && partial) {
      continue;
    }
    if (
      typeof payload[field] !== 'number' ||
      !Number.isFinite(payload[field]) ||
      payload[field] < 0 ||
      payload[field] > MAX_FLOAT
    ) {
      throw createError(400, `${field} must be a non-negative number.`);
    }
    fields[field] = payload[field];
  }

  for (const field of ['enabled', 'use_in_menu']) {
    if (payload[field] !== undefined) {
      if (typeof payload[field] !== 'boolean') {
        throw createError(400, `${field} must be a boolean.`);
      }
      fields[field] = payload[field];
    }
  }

  if (payload.stock !== undefined) {
    if (
      payload.stock !== null &&
      (!Number.isInteger(payload.stock) || payload.stock < 0 || payload.stock > MAX_INTEGER)
    ) {
      throw createError(400, 'stock must be a non-negative integer or null.');
    }
    fields.stock = payload.stock;
  }
  if (payload.description !== undefined) {
    if (
      payload.description !== null &&
      (typeof payload.description !== 'string' || payload.description.length > 255)
    ) {
      throw createError(400, 'description must be a string or null.');
    }
    fields.description = payload.description;
  }
  return fields;
}

function validateCategoryIds(payload) {
  if (payload.category_ids === undefined) {
    return undefined;
  }
  return parseProductIdArray(payload.category_ids);
}

function validateImages(images) {
  if (images === undefined) {
    return undefined;
  }
  if (!Array.isArray(images)) {
    throw createError(400, 'images must be an array.');
  }
  const seenIds = new Set();
  return images.map((image) => {
    if (!image || typeof image !== 'object' || Array.isArray(image)) {
      throw createError(400, 'Each image must be an object.');
    }
    if (image.deleted !== undefined && typeof image.deleted !== 'boolean') {
      throw createError(400, 'Image deleted must be a boolean.');
    }

    if (image.id !== undefined) {
      const id = positiveInteger(image.id, 'image id');
      if (seenIds.has(id)) {
        throw createError(400, 'An image ID may only appear once per request.');
      }
      seenIds.add(id);
      if (image.deleted === true) {
        return { id, deleted: true };
      }
      if (
        image.content === undefined &&
        image.enabled === undefined
      ) {
        throw createError(400, 'An existing image update must change content or enabled.');
      }
      if (image.enabled !== undefined && typeof image.enabled !== 'boolean') {
        throw createError(400, 'Image enabled must be a boolean.');
      }
      return {
        id,
        content: image.content,
        type: image.type,
        enabled: image.enabled
      };
    }

    if (image.deleted === true || typeof image.type !== 'string' || typeof image.content !== 'string') {
      throw createError(400, 'New images require a MIME type and Base64 content.');
    }
    if (image.enabled !== undefined && typeof image.enabled !== 'boolean') {
      throw createError(400, 'Image enabled must be a boolean.');
    }
    return { type: image.type, content: image.content, enabled: image.enabled };
  });
}

function normalizeRadius(value) {
  if (typeof value === 'string') {
    const match = value.match(/^(\d+)px$/);
    if (!match) {
      throw createError(400, 'Option radius must be a non-negative integer or pixel value.');
    }
    value = Number(match[1]);
  }
  if (!Number.isInteger(value) || value < 0 || value > MAX_INTEGER) {
    throw createError(400, 'Option radius must be a non-negative integer.');
  }
  return value;
}

function normalizeOptionValues(value) {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : null;
  if (
    !values ||
    values.length === 0 ||
    values.some((item) => (
      (typeof item !== 'string' && typeof item !== 'number') ||
      String(item).trim() === '' ||
      String(item).includes(',')
    ))
  ) {
    throw createError(400, 'Option values must be a non-empty list of strings.');
  }
  const serialized = values.map((item) => String(item).trim()).join(',');
  if (serialized.length > 255) {
    throw createError(400, 'Option values must be 255 characters or fewer.');
  }
  return serialized;
}

function validateOptions(options) {
  if (options === undefined) {
    return undefined;
  }
  if (!Array.isArray(options)) {
    throw createError(400, 'options must be an array.');
  }
  const seenIds = new Set();
  return options.map((option) => {
    if (!option || typeof option !== 'object' || Array.isArray(option)) {
      throw createError(400, 'Each option must be an object.');
    }
    if (option.deleted !== undefined && typeof option.deleted !== 'boolean') {
      throw createError(400, 'Option deleted must be a boolean.');
    }
    if (option.id !== undefined) {
      const id = positiveInteger(option.id, 'option id');
      if (seenIds.has(id)) {
        throw createError(400, 'An option ID may only appear once per request.');
      }
      seenIds.add(id);
      if (option.deleted === true) {
        return { id, deleted: true };
      }

      const fields = { id };
      for (const field of ['title', 'shape', 'type']) {
        if (option[field] !== undefined) {
          if (
            typeof option[field] !== 'string' ||
            option[field].trim() === '' ||
            (field === 'title' && option[field].trim().length > 255)
          ) {
            throw createError(400, `${field} must be a non-empty string.`);
          }
          fields[field] = option[field].trim();
        }
      }
      if (fields.shape !== undefined && !['square', 'circle'].includes(fields.shape)) {
        throw createError(400, 'Option shape must be square or circle.');
      }
      if (fields.type !== undefined && !['text', 'color'].includes(fields.type)) {
        throw createError(400, 'Option type must be text or color.');
      }
      if (option.radius !== undefined) {
        fields.radius = normalizeRadius(option.radius);
      }
      const values = option.values === undefined ? option.value : option.values;
      if (values !== undefined) {
        fields.values = normalizeOptionValues(values);
      }
      if (Object.keys(fields).length === 1) {
        throw createError(400, 'An existing option update must contain fields to change.');
      }
      return fields;
    }

    if (option.deleted === true) {
      throw createError(400, 'Only existing options can be marked deleted.');
    }
    if (
      typeof option.title !== 'string' ||
      option.title.trim() === '' ||
      option.title.trim().length > 255
    ) {
      throw createError(400, 'Option title is required.');
    }
    const fields = {
      title: option.title.trim(),
      values: normalizeOptionValues(option.values === undefined ? option.value : option.values)
    };
    if (option.shape !== undefined) {
      if (!['square', 'circle'].includes(option.shape)) {
        throw createError(400, 'Option shape must be square or circle.');
      }
      fields.shape = option.shape;
    }
    if (option.type !== undefined) {
      if (!['text', 'color'].includes(option.type)) {
        throw createError(400, 'Option type must be text or color.');
      }
      fields.type = option.type;
    }
    if (option.radius !== undefined) {
      fields.radius = normalizeRadius(option.radius);
    }
    return fields;
  });
}

function validatePayload(payload, partial) {
  const fields = validateProductFields(payload, partial);
  const categoryIds = validateCategoryIds(payload);
  const images = validateImages(payload.images);
  const options = validateOptions(payload.options);
  if (
    !partial &&
    ((images && images.some((image) => image.id !== undefined)) ||
      (options && options.some((option) => option.id !== undefined)))
  ) {
    throw createError(400, 'New products cannot reference existing images or options.');
  }
  if (
    partial &&
    Object.keys(fields).length === 0 &&
    categoryIds === undefined &&
    images === undefined &&
    options === undefined
  ) {
    throw createError(400, 'At least one product field must be provided.');
  }
  return { fields, categoryIds, images, options };
}

function getIncludes(models, fields) {
  const include = [];
  if (fields.includes('category_ids')) {
    include.push({
      model: models.Category,
      as: 'categories',
      attributes: ['id'],
      through: { attributes: [] }
    });
  }
  if (fields.includes('images')) {
    include.push({
      model: models.ProductImage,
      as: 'images',
      attributes: ['id', 'path'],
      separate: true,
      order: [['id', 'ASC']]
    });
  }
  if (fields.includes('options')) {
    include.push({
      model: models.ProductOption,
      as: 'options',
      attributes: ['id', 'title', 'shape', 'radius', 'type', 'values'],
      separate: true,
      order: [['id', 'ASC']]
    });
  }
  return include;
}

function serializeProduct(product, fields) {
  if (!product) {
    throw new Error('Product could not be loaded after persistence.');
  }
  const row = product.toJSON ? product.toJSON() : product;
  const result = {};
  for (const field of fields) {
    if (SCALAR_FIELDS.includes(field) && row[field] !== undefined) {
      result[field] = row[field];
    } else if (field === 'category_ids') {
      result.category_ids = (row.categories || []).map((category) => category.id);
    } else if (field === 'images') {
      result.images = (row.images || []).map((image) => ({
        id: image.id,
        content: imageStorage.mediaUrl(image.path)
      }));
    } else if (field === 'options') {
      result.options = (row.options || []).map((option) => ({
        id: option.id,
        title: option.title,
        shape: option.shape,
        radius: option.radius,
        type: option.type,
        values: option.values.split(',')
      }));
    }
  }
  return result;
}

async function validateCategoryReferences(Category, categoryIds, transaction) {
  if (!categoryIds || categoryIds.length === 0) {
    return;
  }
  const categories = await Category.findAll({
    attributes: ['id'],
    where: { id: { [Op.in]: categoryIds } },
    transaction
  });
  if (categories.length !== categoryIds.length) {
    throw createError(400, 'One or more category IDs do not exist.');
  }
}

function getImageUploads(images) {
  const uploads = [];
  const plans = images.map((image) => {
    const isMediaReference = typeof image.content === 'string' &&
      (/^https?:\/\//i.test(image.content) || image.content.startsWith('/media/'));
    if (image.id === undefined || (
      image.deleted !== true &&
      image.content !== undefined &&
      !isMediaReference
    )) {
      const uploadIndex = uploads.length;
      uploads.push({ type: image.type, content: image.content });
      return { uploadIndex };
    }
    return { uploadIndex: null };
  });
  return { uploads, plans };
}

async function processImageMutations({
  images,
  plans,
  staged,
  productId,
  models,
  transaction,
  removedPaths
}) {
  if (!images) {
    return;
  }
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    const plan = plans[index];
    if (image.id === undefined) {
      await models.ProductImage.create({
        product_id: productId,
        path: staged[plan.uploadIndex].path,
        ...(image.enabled === undefined ? {} : { enabled: image.enabled })
      }, { transaction });
      continue;
    }

    const record = await models.ProductImage.findOne({
      where: { id: image.id, product_id: productId },
      transaction
    });
    if (!record) {
      throw createError(400, `Image ${image.id} does not belong to this product.`);
    }
    if (image.deleted === true) {
      removedPaths.push(record.path);
      await record.destroy({ transaction });
      continue;
    }

    const changes = {};
    if (image.enabled !== undefined) {
      changes.enabled = image.enabled;
    }
    if (plan.uploadIndex !== null) {
      changes.path = staged[plan.uploadIndex].path;
    } else if (image.content !== undefined) {
      changes.path = await imageStorage.resolveMediaReference(image.content);
    }
    if (changes.path !== undefined && changes.path !== record.path) {
      removedPaths.push(record.path);
    }
    await record.update(changes, { transaction });
  }
}

async function processOptionMutations({ options, productId, models, transaction }) {
  if (!options) {
    return;
  }
  for (const option of options) {
    if (option.id === undefined) {
      await models.ProductOption.create({ ...option, product_id: productId }, { transaction });
      continue;
    }
    const record = await models.ProductOption.findOne({
      where: { id: option.id, product_id: productId },
      transaction
    });
    if (!record) {
      throw createError(400, `Option ${option.id} does not belong to this product.`);
    }
    if (option.deleted === true) {
      await record.destroy({ transaction });
    } else {
      const changes = { ...option };
      delete changes.id;
      await record.update(changes, { transaction });
    }
  }
}

async function removeUnreferencedImages(paths, ProductImage) {
  for (const imagePath of new Set(paths)) {
    const reference = await ProductImage.findOne({ where: { path: imagePath } });
    if (!reference) {
      await imageStorage.removeStoredImages([imagePath]);
    }
  }
}

async function createProduct(payload) {
  const { fields, categoryIds, images = [], options = [] } = validatePayload(payload, false);
  const models = getModels();
  const { uploads } = getImageUploads(images);
  const staged = await imageStorage.stageImages(uploads);

  try {
    return await models.Product.sequelize.transaction(async (transaction) => {
      await validateCategoryReferences(models.Category, categoryIds || [], transaction);
      const product = await models.Product.create(fields, { transaction });
      if (categoryIds && categoryIds.length > 0) {
        await product.setCategories(categoryIds, { transaction });
      }

      const imagePlans = images.map((image, index) => ({ uploadIndex: index }));
      await processImageMutations({
        images,
        plans: imagePlans,
        staged,
        productId: product.id,
        models,
        transaction,
        removedPaths: []
      });
      await processOptionMutations({ options, productId: product.id, models, transaction });
      await imageStorage.commitStagedImages(staged);

      const created = await models.Product.findByPk(product.id, {
        include: getIncludes(models, PRODUCT_FIELDS),
        transaction
      });
      return serializeProduct(created, DEFAULT_PRODUCT_FIELDS);
    });
  } catch (error) {
    await imageStorage.discardStagedImages(staged);
    throw error;
  }
}

async function getMatchingProductIdsForCategories(ProductCategory, categoryIds) {
  const memberships = await ProductCategory.findAll({
    attributes: ['product_id'],
    where: { category_id: { [Op.in]: categoryIds } },
    raw: true
  });
  return [...new Set(memberships.map((row) => row.product_id))];
}

async function getMatchingProductIdsForOption(ProductOption, filter) {
  const values = filter.values.map((value) => (
    Sequelize.where(
      Sequelize.fn('FIND_IN_SET', value, Sequelize.col('values')),
      { [Op.gt]: 0 }
    )
  ));
  const matches = await ProductOption.findAll({
    attributes: ['product_id'],
    where: { id: filter.id, [Op.or]: values },
    raw: true
  });
  return new Set(matches.map((row) => row.product_id));
}

function intersectSets(left, right) {
  return new Set([...left].filter((value) => right.has(value)));
}

async function searchProducts(query) {
  const { limit, page, options: pagination } = parsePagination(query);
  const fields = parseFields(query.fields);
  const categoryIds = parseCategoryIds(query.category_ids);
  const priceRange = parsePriceRange(query['price-range']);
  const optionFilters = parseOptionFilters(query);
  const where = {};

  if (query.match !== undefined) {
    if (typeof query.match !== 'string' || query.match.trim() === '' || query.match.length > 200) {
      throw createError(400, 'match must be a non-empty search string up to 200 characters.');
    }
    const term = `%${query.match.trim()}%`;
    where[Op.or] = [
      { name: { [Op.like]: term } },
      { description: { [Op.like]: term } }
    ];
  }
  if (priceRange) {
    where.price = { [Op.between]: priceRange };
  }

  const models = getModels();
  let matchingIds;
  if (categoryIds) {
    matchingIds = new Set(await getMatchingProductIdsForCategories(
      models.ProductCategory,
      categoryIds
    ));
  }
  for (const filter of optionFilters) {
    const optionIds = await getMatchingProductIdsForOption(models.ProductOption, filter);
    matchingIds = matchingIds === undefined ? optionIds : intersectSets(matchingIds, optionIds);
  }
  if (matchingIds !== undefined) {
    where.id = { [Op.in]: [...matchingIds] };
  }

  const attributes = fields.filter((field) => SCALAR_FIELDS.includes(field));
  const result = await models.Product.findAndCountAll({
    ...pagination,
    attributes,
    distinct: true,
    where,
    include: getIncludes(models, fields),
    order: [['id', 'ASC']]
  });
  return {
    data: result.rows.map((product) => serializeProduct(product, fields)),
    total: result.count,
    limit,
    page
  };
}

async function getProductById(id) {
  const productId = parseId(id, 'Product ID');
  const models = getModels();
  const product = await models.Product.findByPk(productId, {
    include: getIncludes(models, DEFAULT_PRODUCT_FIELDS)
  });
  if (!product) {
    throw createError(404, 'Product not found.');
  }
  return serializeProduct(product, DEFAULT_PRODUCT_FIELDS);
}

async function updateProduct(id, payload) {
  const productId = parseId(id, 'Product ID');
  const { fields, categoryIds, images, options } = validatePayload(payload, true);
  const models = getModels();
  const { uploads, plans } = getImageUploads(images || []);
  const staged = await imageStorage.stageImages(uploads);
  const removedPaths = [];

  try {
    await models.Product.sequelize.transaction(async (transaction) => {
      const product = await models.Product.findByPk(productId, { transaction });
      if (!product) {
        throw createError(404, 'Product not found.');
      }
      await validateCategoryReferences(models.Category, categoryIds, transaction);
      if (Object.keys(fields).length > 0) {
        await product.update(fields, { transaction });
      }
      if (categoryIds !== undefined) {
        await product.setCategories(categoryIds, { transaction });
      }

      await processImageMutations({
        images,
        plans,
        staged,
        productId,
        models,
        transaction,
        removedPaths
      });
      await processOptionMutations({ options, productId, models, transaction });
      await imageStorage.commitStagedImages(staged);
    });
  } catch (error) {
    await imageStorage.discardStagedImages(staged);
    throw error;
  }

  await removeUnreferencedImages(removedPaths, models.ProductImage);
}

async function deleteProduct(id) {
  const productId = parseId(id, 'Product ID');
  const models = getModels();
  const removedPaths = [];

  await models.Product.sequelize.transaction(async (transaction) => {
    const product = await models.Product.findByPk(productId, { transaction });
    if (!product) {
      throw createError(404, 'Product not found.');
    }
    const images = await models.ProductImage.findAll({
      attributes: ['path'],
      where: { product_id: productId },
      transaction
    });
    removedPaths.push(...images.map((image) => image.path));
    await models.ProductImage.destroy({ where: { product_id: productId }, transaction });
    await models.ProductOption.destroy({ where: { product_id: productId }, transaction });
    await models.ProductCategory.destroy({ where: { product_id: productId }, transaction });
    await product.destroy({ transaction });
  });

  await removeUnreferencedImages(removedPaths, models.ProductImage);
}

module.exports = {
  createProduct,
  deleteProduct,
  getProductById,
  parseFields,
  parseOptionFilters,
  parsePagination,
  parsePriceRange,
  searchProducts,
  updateProduct
};

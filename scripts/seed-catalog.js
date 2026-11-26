const fs = require('fs/promises');
const path = require('path');
const { pathToFileURL } = require('url');

const PAGE_SIZE = 100;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST_BYTES = 10 * 1024 * 1024;
const CATEGORIES = [
  { name: 'Cano alto', slug: 'cano-alto' },
  { name: 'Casual', slug: 'casual' },
  { name: 'Esportivo', slug: 'esportivo' }
];

function parseArguments(args) {
  const options = {
    apiUrl: 'http://localhost:3000',
    frontendDir: null,
    help: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }

    const optionNames = {
      '--api-url': 'apiUrl',
      '--frontend-dir': 'frontendDir'
    };
    const optionName = optionNames[argument];
    if (!optionName || !args[index + 1] || args[index + 1].startsWith('--')) {
      throw new Error(`Argumento inválido ou sem valor: ${argument}`);
    }
    options[optionName] = args[index + 1];
    index += 1;
  }

  if (!options.help && !options.frontendDir) {
    throw new Error('Informe o diretório do frontend com --frontend-dir.');
  }

  if (!options.help) {
    const apiUrl = new URL(options.apiUrl);
    if (
      !['http:', 'https:'].includes(apiUrl.protocol) ||
      apiUrl.username ||
      apiUrl.password ||
      apiUrl.pathname !== '/' ||
      apiUrl.search ||
      apiUrl.hash
    ) {
      throw new Error('--api-url deve ser uma origem HTTP(S), sem caminho ou credenciais.');
    }
    options.apiUrl = apiUrl.origin;
    options.frontendDir = path.resolve(options.frontendDir);
  }

  return options;
}

function showHelp() {
  console.log(
    'Uso: npm run seed:catalog -- --frontend-dir <caminho> [--api-url http://localhost:3000]'
  );
  console.log('O JWT é solicitado de forma interativa e não é exibido.');
}

function normalizeSlug(slug) {
  return String(slug).trim().toLowerCase();
}

async function loadCatalog(frontendDir) {
  const catalogPath = path.join(frontendDir, 'src', 'data', 'catalogProducts.js');
  const publicDir = path.join(frontendDir, 'public');

  let catalogModule;
  try {
    catalogModule = await import(pathToFileURL(catalogPath).href);
  } catch (error) {
    throw new Error(`Não foi possível carregar o catálogo do frontend: ${error.message}`, {
      cause: error
    });
  }

  const products = catalogModule.catalogProducts;
  if (!Array.isArray(products) || products.length !== 8) {
    throw new Error('O catálogo precisa exportar exatamente os oito produtos esperados.');
  }

  const seenProductSlugs = new Set();
  const expectedCategorySlugs = new Set(CATEGORIES.map((category) => category.slug));
  const preparedProducts = [];

  for (const product of products) {
    if (
      !product ||
      typeof product.id !== 'string' ||
      !/^sneaker-[1-8]$/.test(product.id) ||
      seenProductSlugs.has(normalizeSlug(product.id)) ||
      typeof product.name !== 'string' ||
      product.name.trim() === '' ||
      !expectedCategorySlugs.has(product.category) ||
      typeof product.image !== 'string' ||
      !product.image.startsWith('/') ||
      product.image.startsWith('//') ||
      typeof product.price !== 'number' ||
      !Number.isFinite(product.price) ||
      product.price < 0 ||
      (product.priceDiscount !== undefined &&
        (typeof product.priceDiscount !== 'number' ||
          !Number.isFinite(product.priceDiscount) ||
          product.priceDiscount < 0 ||
          product.priceDiscount > product.price))
    ) {
      throw new Error(`Dados inválidos no produto do catálogo: ${product && product.id}`);
    }

    seenProductSlugs.add(normalizeSlug(product.id));
    const imagePath = resolveCatalogImage(publicDir, product.image);
    let image;
    try {
      image = await fs.readFile(imagePath);
    } catch (error) {
      throw new Error(`Imagem ausente para ${product.id}: ${product.image}`, { cause: error });
    }

    if (
      image.length === 0 ||
      image.length > MAX_IMAGE_BYTES ||
      image[0] !== 0xff ||
      image[1] !== 0xd8 ||
      image[2] !== 0xff
    ) {
      throw new Error(`A imagem de ${product.id} não é um JPEG válido ou excede 5 MiB.`);
    }

    preparedProducts.push({
      slug: product.id,
      categorySlug: product.category,
      payload: {
        enabled: true,
        name: product.name.trim(),
        slug: product.id,
        price: product.price,
        price_with_discount: product.priceDiscount ?? product.price,
        images: [{
          type: 'image/jpeg',
          content: image.toString('base64')
        }]
      }
    });
  }

  if (seenProductSlugs.size !== 8) {
    throw new Error('O catálogo contém IDs duplicados ou ausentes.');
  }

  return { products: preparedProducts };
}

function resolveCatalogImage(publicDir, catalogImage) {
  const relativePath = catalogImage.slice(1).replace(/\//g, path.sep);
  const imagePath = path.resolve(publicDir, relativePath);
  const pathFromPublic = path.relative(publicDir, imagePath);
  if (
    !pathFromPublic ||
    pathFromPublic.startsWith('..') ||
    path.isAbsolute(pathFromPublic) ||
    !/\.jpe?g$/i.test(imagePath)
  ) {
    throw new Error(`Caminho de imagem inválido no catálogo: ${catalogImage}`);
  }
  return imagePath;
}

function promptForToken() {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('A solicitação do JWT exige um terminal interativo.'));
      return;
    }

    const wasRaw = input.isRaw;
    let value = '';
    let finished = false;

    const cleanup = () => {
      if (finished) {
        return;
      }
      finished = true;
      input.removeListener('data', onData);
      process.removeListener('SIGINT', onSignalInterrupt);
      input.setRawMode(wasRaw);
      input.pause();
      process.stdout.write('\n');
    };

    const cancel = () => {
      cleanup();
      reject(new Error('Solicitação do JWT cancelada.'));
    };

    const onSignalInterrupt = () => cancel();
    const onData = (chunk) => {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      for (const byte of bytes) {
        if (byte === 3 || byte === 4) {
          cancel();
          return;
        }
        if (byte === 10 || byte === 13) {
          cleanup();
          if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
            reject(new Error('O valor informado não tem o formato de um JWT.'));
          } else {
            resolve(value);
          }
          return;
        }
        if (byte === 8 || byte === 127) {
          value = value.slice(0, -1);
        } else if (byte >= 33 && byte <= 126) {
          value += String.fromCharCode(byte);
        }
      }
    };

    try {
      input.setRawMode(true);
      input.resume();
      input.on('data', onData);
      process.once('SIGINT', onSignalInterrupt);
      process.stdout.write('JWT (entrada oculta): ');
    } catch (error) {
      cleanup();
      reject(new Error(`Não foi possível habilitar a entrada oculta: ${error.message}`));
    }
  });
}

function redact(message, token) {
  return token ? String(message).split(token).join('[JWT ocultado]') : String(message);
}

async function requestJson(apiUrl, route, { token, method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  const options = { method, headers };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    const serialized = JSON.stringify(body);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_REQUEST_BYTES) {
      throw new Error('O payload excede o limite JSON de 10 MiB da API.');
    }
    options.body = serialized;
  }

  let response;
  try {
    response = await fetch(new URL(route, `${apiUrl}/`), options);
  } catch (error) {
    throw new Error(`Falha de comunicação com a API: ${error.message}`, { cause: error });
  }

  const responseText = await response.text();
  let responseBody = null;
  if (responseText) {
    try {
      responseBody = JSON.parse(responseText);
    } catch (error) {
      throw new Error(`A API retornou JSON inválido (HTTP ${response.status}).`, { cause: error });
    }
  }

  const expectedStatus = method === 'POST' ? 201 : 200;
  if (response.status !== expectedStatus) {
    const apiMessage = responseBody?.error?.message;
    const message = typeof apiMessage === 'string'
      ? apiMessage
      : `Resposta inesperada da API: HTTP ${response.status}.`;
    throw new Error(redact(message, token));
  }

  if (!responseBody || typeof responseBody !== 'object') {
    throw new Error(`Resposta JSON ausente ou inválida da API (HTTP ${response.status}).`);
  }
  return responseBody;
}

async function getAllRecords(apiUrl, route, fields) {
  const records = [];
  let expectedTotal;
  let page = 1;

  while (expectedTotal === undefined || records.length < expectedTotal) {
    const query = new URLSearchParams({
      fields,
      limit: String(PAGE_SIZE),
      page: String(page)
    });
    const result = await requestJson(apiUrl, `${route}?${query}`);
    if (
      !Array.isArray(result.data) ||
      !Number.isSafeInteger(result.total) ||
      result.total < 0
    ) {
      throw new Error(`Formato inesperado na resposta de ${route}.`);
    }
    if (expectedTotal !== undefined && result.total !== expectedTotal) {
      throw new Error(`O total de registros mudou durante a consulta de ${route}.`);
    }
    expectedTotal = result.total;
    records.push(...result.data);
    if (records.length > expectedTotal) {
      throw new Error(`A paginação de ${route} retornou registros inconsistentes.`);
    }
    if (records.length < expectedTotal && result.data.length === 0) {
      throw new Error(`A paginação de ${route} terminou antes do total informado.`);
    }
    page += 1;
  }

  return records;
}

function indexRecordsBySlug(records, label, requireId = false) {
  const index = new Map();
  for (const record of records) {
    if (
      !record ||
      typeof record.slug !== 'string' ||
      (requireId && (!Number.isSafeInteger(record.id) || record.id < 1))
    ) {
      throw new Error(`A API retornou um ${label} sem slug ou ID válido.`);
    }
    const slug = normalizeSlug(record.slug);
    if (index.has(slug) && label === 'categoria') {
      throw new Error(`Há mais de uma categoria existente com o slug "${record.slug}".`);
    }
    if (!index.has(slug)) {
      index.set(slug, record);
    }
  }
  return index;
}

async function runSeed({ apiUrl, frontendDir }) {
  if (typeof fetch !== 'function') {
    throw new Error('Este script requer Node.js 18 ou superior (fetch integrado).');
  }

  const { products } = await loadCatalog(frontendDir);
  console.log(`Catálogo validado: ${products.length} produtos e imagens JPEG.`);
  const token = await promptForToken();
  const stats = {
    categories: { created: 0, ignored: 0 },
    products: { created: 0, ignored: 0 }
  };

  try {
    console.log('Consultando categorias e produtos existentes antes de qualquer criação...');
    const [existingCategories, existingProducts] = await Promise.all([
      getAllRecords(apiUrl, '/v1/category/search', 'id,name,slug'),
      getAllRecords(apiUrl, '/v1/product/search', 'id,slug')
    ]);
    const categoriesBySlug = indexRecordsBySlug(existingCategories, 'categoria', true);
    const productsBySlug = indexRecordsBySlug(existingProducts, 'produto');

    for (const category of CATEGORIES) {
      const key = normalizeSlug(category.slug);
      const existing = categoriesBySlug.get(key);
      if (existing) {
        stats.categories.ignored += 1;
        console.log(`Categoria ignorada (já existe): ${category.slug}`);
        continue;
      }

      console.log(`Criando categoria: ${category.slug}`);
      const created = await requestJson(apiUrl, '/v1/category', {
        method: 'POST',
        token,
        body: category
      });
      if (!Number.isSafeInteger(created.id) || created.id < 1) {
        throw new Error(`A API não retornou um ID válido para a categoria ${category.slug}.`);
      }
      categoriesBySlug.set(key, created);
      stats.categories.created += 1;
    }

    for (const product of products) {
      const key = normalizeSlug(product.slug);
      if (productsBySlug.has(key)) {
        stats.products.ignored += 1;
        console.log(`Produto ignorado (já existe): ${product.slug}`);
        continue;
      }

      const category = categoriesBySlug.get(normalizeSlug(product.categorySlug));
      if (!category || !Number.isSafeInteger(category.id) || category.id < 1) {
        throw new Error(`Não foi possível resolver a categoria ${product.categorySlug}.`);
      }

      const payload = {
        ...product.payload,
        category_ids: [category.id]
      };
      console.log(`Criando produto: ${product.slug}`);
      await requestJson(apiUrl, '/v1/product', {
        method: 'POST',
        token,
        body: payload
      });
      productsBySlug.set(key, { slug: product.slug });
      stats.products.created += 1;
    }

    console.log('Carga inicial concluída.');
  } catch (error) {
    throw new Error(redact(error.message, token), { cause: error });
  } finally {
    console.log(
      `Resumo: categorias criadas=${stats.categories.created}, ignoradas=${stats.categories.ignored}; ` +
      `produtos criados=${stats.products.created}, ignorados=${stats.products.ignored}.`
    );
  }
}

async function main() {
  try {
    const options = parseArguments(process.argv.slice(2));
    if (options.help) {
      showHelp();
      return;
    }
    await runSeed(options);
  } catch (error) {
    console.error(`Seed não concluído: ${error.message}`);
    process.exitCode = 1;
  }
}

main();

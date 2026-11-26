const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

const MEDIA_ROOT = path.resolve(__dirname, '..', '..', 'uploads');
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MIME_TYPES = {
  'image/gif': { extension: 'gif', signature: (buffer) => buffer.toString('ascii', 0, 3) === 'GIF' },
  'image/jpeg': { extension: 'jpg', signature: (buffer) => (
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  ) },
  'image/jpg': { extension: 'jpg', canonicalType: 'image/jpeg', signature: (buffer) => (
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  ) },
  'image/png': { extension: 'png', signature: (buffer) => (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) },
  'image/webp': { extension: 'webp', signature: (buffer) => (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) }
};

function createError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function safeStoredPath(relativePath) {
  if (typeof relativePath !== 'string' || relativePath.includes('\\')) {
    throw createError(400, 'Invalid image path.');
  }
  const segments = relativePath.split('/');
  if (
    segments.length < 2 ||
    segments[0] !== 'products' ||
    segments.some((segment) => (
      segment === '' ||
      segment === '.' ||
      segment === '..' ||
      !/^[A-Za-z0-9._-]+$/.test(segment)
    )) ||
    !/\.(?:gif|jpe?g|png|webp)$/i.test(segments[segments.length - 1])
  ) {
    throw createError(400, 'Invalid image path.');
  }
  const absolutePath = path.resolve(MEDIA_ROOT, ...segments);
  const rootPrefix = `${MEDIA_ROOT}${path.sep}`;
  if (!absolutePath.startsWith(rootPrefix)) {
    throw createError(400, 'Invalid image path.');
  }
  return absolutePath;
}

function parseBase64Image(image) {
  if (!image || typeof image !== 'object' || Array.isArray(image)) {
    throw createError(400, 'Each image must contain a MIME type and Base64 content.');
  }

  let type = typeof image.type === 'string' ? image.type.toLowerCase() : '';
  let typeInfo = type ? MIME_TYPES[type] : undefined;
  if (type && !typeInfo) {
    throw createError(400, 'Unsupported image type.');
  }
  if (typeof image.content !== 'string') {
    throw createError(400, 'Image content must be Base64.');
  }

  let encodedContent = image.content;
  if (encodedContent.startsWith('data:')) {
    const dataUri = encodedContent.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]*)$/i);
    const dataUriType = dataUri && dataUri[1].toLowerCase();
    const dataUriInfo = dataUriType && MIME_TYPES[dataUriType];
    if (!dataUri || !dataUriInfo || (type && dataUriType !== type)) {
      throw createError(400, 'Image data URI type does not match its MIME type.');
    }
    if (!typeInfo) {
      typeInfo = dataUriInfo;
    }
    encodedContent = dataUri[2];
  }

  encodedContent = encodedContent.replace(/\s/g, '');
  if (
    encodedContent.length === 0 ||
    encodedContent.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encodedContent)
  ) {
    throw createError(400, 'Image content must be valid Base64.');
  }

  const buffer = Buffer.from(encodedContent, 'base64');
  if (
    buffer.length === 0 ||
    buffer.length > MAX_IMAGE_BYTES ||
    buffer.toString('base64').replace(/=+$/, '') !== encodedContent.replace(/=+$/, '')
  ) {
    throw createError(400, 'Image content is empty, invalid, or too large.');
  }

  if (!typeInfo) {
    typeInfo = Object.values(MIME_TYPES).find((candidate) => (
      candidate.signature(buffer)
    ));
  }
  if (!typeInfo) {
    throw createError(400, 'Image content does not match a supported MIME type.');
  }

  if (!typeInfo.signature(buffer)) {
    throw createError(400, 'Image content does not match its MIME type.');
  }

  return { buffer, extension: typeInfo.extension };
}

async function stageImage(image) {
  const { buffer, extension } = parseBase64Image(image);
  const id = crypto.randomBytes(16).toString('hex');
  const fileName = `${id}.${extension}`;
  const temporaryDirectory = path.join(MEDIA_ROOT, '.staging');
  const temporaryPath = path.join(temporaryDirectory, `${id}.tmp`);

  try {
    await fs.mkdir(temporaryDirectory, { recursive: true });
    await fs.writeFile(temporaryPath, buffer, { flag: 'wx' });
  } catch (error) {
    await fs.rm(temporaryPath, { force: true });
    throw error;
  }

  return {
    path: `products/${fileName}`,
    temporaryPath,
    finalPath: path.join(MEDIA_ROOT, 'products', fileName)
  };
}

async function stageImages(images) {
  const staged = [];
  try {
    for (const image of images) {
      staged.push(await stageImage(image));
    }
    return staged;
  } catch (error) {
    await discardStagedImages(staged);
    throw error;
  }
}

async function commitStagedImages(staged) {
  for (const image of staged) {
    await fs.mkdir(path.dirname(image.finalPath), { recursive: true });
    await fs.rename(image.temporaryPath, image.finalPath);
  }
}

async function discardStagedImages(staged) {
  for (const image of staged) {
    await fs.rm(image.temporaryPath, { force: true });
    await fs.rm(image.finalPath, { force: true });
  }
}

async function removeStoredImages(relativePaths) {
  for (const relativePath of new Set(relativePaths)) {
    await fs.rm(safeStoredPath(relativePath), { force: true });
  }
}

async function resolveMediaReference(content) {
  if (typeof content !== 'string') {
    throw createError(400, 'Image content must be Base64 or a local media URL.');
  }

  let pathname;
  if (content.startsWith('/media/')) {
    try {
      pathname = new URL(content, 'http://localhost').pathname;
    } catch {
      throw createError(400, 'Invalid image path.');
    }
  } else {
    let url;
    try {
      url = new URL(content);
    } catch {
      throw createError(400, 'Image content must be Base64 or a local media URL.');
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw createError(400, 'Only HTTP(S) local media URLs may be used for existing images.');
    }
    pathname = url.pathname;
  }

  if (!pathname.startsWith('/media/')) {
    throw createError(400, 'Only local media URLs may be used for existing images.');
  }

  let relativePath;
  try {
    relativePath = decodeURIComponent(pathname.slice('/media/'.length));
  } catch {
    throw createError(400, 'Invalid image path.');
  }

  const absolutePath = safeStoredPath(relativePath);
  try {
    await fs.access(absolutePath);
  } catch {
    throw createError(400, 'Referenced image does not exist on this server.');
  }
  return relativePath;
}

function mediaUrl(relativePath) {
  return `/media/${relativePath.split('/').map(encodeURIComponent).join('/')}`;
}

function getMediaRoot() {
  return MEDIA_ROOT;
}

module.exports = {
  commitStagedImages,
  discardStagedImages,
  getMediaRoot,
  mediaUrl,
  parseBase64Image,
  removeStoredImages,
  resolveMediaReference,
  stageImages
};

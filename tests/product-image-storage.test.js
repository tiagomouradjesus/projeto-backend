const fs = require('fs/promises');
const imageStorage = require('../src/services/product-image-storage');
const request = require('supertest');
const app = require('../src/app');

describe('product image storage validation', () => {
  const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf5sAAAAASUVORK5CYII=';

  it('accepts a Base64 PNG with a matching MIME type', () => {
    const parsed = imageStorage.parseBase64Image({
      type: 'image/png',
      content: pngBase64
    });
    expect(parsed.extension).toBe('png');
    expect(parsed.buffer.length).toBeGreaterThan(0);

    expect(imageStorage.parseBase64Image({ content: pngBase64 }).extension).toBe('png');
  });

  it('stores the upload and serves it from the media route', async () => {
    const staged = await imageStorage.stageImages([{
      type: 'image/png',
      content: pngBase64
    }]);

    try {
      await imageStorage.commitStagedImages(staged);
      const response = await request(app).get(imageStorage.mediaUrl(staged[0].path));
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/^image\/png/);
      await expect(imageStorage.resolveMediaReference(
        imageStorage.mediaUrl(staged[0].path)
      )).resolves.toBe(staged[0].path);
      await expect(fs.readFile(staged[0].finalPath)).resolves.toEqual(
        imageStorage.parseBase64Image({ type: 'image/png', content: pngBase64 }).buffer
      );
    } finally {
      await imageStorage.discardStagedImages(staged);
    }
  });

  it('rejects invalid Base64, mismatched MIME content, and unsafe media paths', async () => {
    expect(() => imageStorage.parseBase64Image({
      type: 'image/png',
      content: 'not-base64'
    })).toThrow(/Base64/);
    expect(() => imageStorage.parseBase64Image({
      type: 'image/jpeg',
      content: pngBase64
    })).toThrow(/does not match/);
    await expect(imageStorage.resolveMediaReference(
      'https://example.test/media/products/%2e%2e%2fsecret.png'
    )).rejects.toMatchObject({ status: 400 });
  });
});

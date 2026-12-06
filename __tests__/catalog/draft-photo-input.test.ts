import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { publicUrl } from '../../lib/storage';
import { draftPhotoInputs } from '../../lib/catalog/draft-photo-input';

test('the writer receives compact, ordered JPEGs while the original photos stay untouched', async t => {
  const urls = [0, 1, 2, 3].map(i => publicUrl('products/new/saree-' + i + '.jpg'));
  const original = await sharp({create:{width:3000,height:2250,channels:3,background:'#a6935a'}}).jpeg().toBuffer();
  const requests:string[] = [];
  t.mock.method(globalThis, 'fetch', async (url:string) => {
    requests.push(url);
    return new Response(new Uint8Array(original));
  });
  const previews = await draftPhotoInputs(urls);
  assert.deepEqual(requests, urls);
  assert.equal(previews.length, 4);
  for (const preview of previews) {
    assert.match(preview, /^data:image\/jpeg;base64,/);
    const bytes = Buffer.from(preview.split(',')[1], 'base64');
    const meta = await sharp(bytes).metadata();
    assert.equal(meta.width, 896);
    assert.equal(meta.height, 672);
    assert.ok(bytes.length < original.length);
  }
  await assert.rejects(draftPhotoInputs(['https://outside.example/photo.jpg']), /invalid_photo/);
  assert.equal(requests.length,4);
});

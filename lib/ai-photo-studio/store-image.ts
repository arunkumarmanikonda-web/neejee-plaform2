import {saveStudioPreview} from '@/lib/catalog/raw-photo-storage';
import {uploadFile} from '@/lib/storage';

// Stock photos are fetched only from provider-owned image hosts, then retained with the SKU.
export async function storeStudioImage(raw: string, path: string, privatePreview=false) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || !(url.hostname === 'fal.media' || url.hostname.endsWith('.fal.media'))) {
    throw new Error('The provider returned an unrecognised image host.');
  }
  const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(30000)});
  if (!response.ok || !response.body) throw new Error('The generated photograph could not be downloaded.');
  const reader=response.body.getReader(), chunks:Uint8Array[]=[];
  let bytes=0;
  try {
    while (true) {
      const part=await reader.read();
      if (part.done) break;
      bytes+=part.value.byteLength;
      if (bytes>15*1024*1024) { await reader.cancel(); throw new Error('Generated photograph exceeds the file limit.'); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const jpeg=Buffer.concat(chunks);
  if (jpeg.length<4 || jpeg[0]!==255 || jpeg[1]!==216 || jpeg.at(-2)!==255 || jpeg.at(-1)!==217) {
    throw new Error('The generated image is not a complete JPEG.');
  }
  return privatePreview ? saveStudioPreview(path,jpeg) : (await uploadFile(path,jpeg,'image/jpeg')).url;
}

import sharp from 'sharp';
import { rawPhotoPath,studioPreviewPath } from './raw-photo-reference';
import { fetchCatalogueUpload, storagePathFromPublicUrl } from '@/lib/storage';

const maxBytes = 15 * 1024 * 1024;

export async function readCataloguePhotoBytes(url: string) {
  const rawPath=rawPhotoPath(url) || studioPreviewPath(url);
  if (!rawPath && !storagePathFromPublicUrl(url)?.startsWith('products/')) throw new Error('invalid_photo');
  const response = rawPath ? await fetchCatalogueUpload('raw/'+rawPath) : await fetch(url, {redirect:'error', cache:'no-store', signal:AbortSignal.timeout(15000)});
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes) throw new Error('photo_unavailable');
  const reader=response.body.getReader();
  const parts:Uint8Array[]=[];
  let size=0;
  try {
    while (true) {
      const chunk=await reader.read();
      if (chunk.done) break;
      size+=chunk.value.byteLength;
      if (size>maxBytes) {await reader.cancel();throw new Error('photo_too_large');}
      parts.push(chunk.value);
    }
  } finally {reader.releaseLock();}
  return Buffer.concat(parts);
}

async function preview(url: string) {
  const bytes=await sharp(await readCataloguePhotoBytes(url),{limitInputPixels:64000000}).rotate()
    .resize({width:896,height:896,fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:78}).toBuffer();
  return 'data:image/jpeg;base64,'+bytes.toString('base64');
}

export async function draftPhotoInputs(urls:string[]) {
  const images:string[]=[];
  for (let i=0;i<urls.length;i+=3) images.push(...await Promise.all(urls.slice(i,i+3).map(preview)));
  return images;
}

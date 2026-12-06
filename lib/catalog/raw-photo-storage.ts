import {createHash} from 'node:crypto';
import {CATALOGUE_STAGING_BUCKET, deleteFile, fetchCatalogueUpload, privateStudioReadUrl, publicUrl, saveCatalogueSource, uploadFile} from '@/lib/storage';
import {isRawFolder, rawPhotoPath, rawPhotoRoute, studioPreviewPath} from './raw-photo-reference';

export async function saveCataloguePhoto(path:string,bytes:Buffer,type:string) {
  if (!isRawFolder(path)) return uploadFile(path,bytes,type);
  await saveCatalogueSource(path,bytes,type);
  return {path,url:rawPhotoRoute+path};
}

export async function providerPhoto(url:string) {
  const path=rawPhotoPath(url);
  return path ? privateStudioReadUrl('raw/'+path,CATALOGUE_STAGING_BUCKET) : url;
}

// Copy and verify historical source files before withdrawing the public object.
// A restart after withdrawal can safely continue from the verified private copy.
export async function archivePublicSource(path:string, kind:'source'|'withdrawn-preview'='source') {
  const validate = kind==='source' ? rawPhotoPath : studioPreviewPath;
  if (validate(rawPhotoRoute+path)!==path) throw Error('Invalid catalogue photo path');
  const origin=await fetch(publicUrl(path),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  const readPrivate=()=>fetchCatalogueUpload('raw/'+path);
  if (!origin.ok) {
    if ((origin.status===400 || origin.status===404) && (await readPrivate()).ok) return;
    throw Error('Cannot read source photo');
  }
  const bytes=Buffer.from(await origin.arrayBuffer());
  if (!bytes.length || bytes.length>15*1024*1024) throw Error('Invalid source size');
  if (kind==='source') await saveCatalogueSource(path,bytes,origin.headers.get('content-type')||'image/jpeg');
  const copy=await readPrivate();
  const digest=(value:Buffer)=>createHash('sha256').update(value).digest('hex');
  if (!copy.ok || digest(Buffer.from(await copy.arrayBuffer()))!==digest(bytes)) throw Error('Private copy verification failed');
  await deleteFile(path);
}

export async function saveStudioPreview(path:string,jpeg:Buffer) {
  const url=rawPhotoRoute+path;
  if (!studioPreviewPath(url)) throw Error('Invalid studio preview path');
  await saveCatalogueSource(path,jpeg,'image/jpeg');
  return url;
}

// Called only after an administrator selects specific generated variants for publication.
export async function publishStudioPreview(url:string) {
  const path=studioPreviewPath(url);
  if (!path) return url;
  const res=await fetchCatalogueUpload('raw/'+path);
  if (!res.ok) throw Error('A selected studio photograph could not be read. Please retry.');
  const jpeg=Buffer.from(await res.arrayBuffer());
  return (await uploadFile(path,jpeg,'image/jpeg')).url;
}

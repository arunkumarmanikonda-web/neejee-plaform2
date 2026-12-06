import {saveCataloguePhoto} from '@/lib/catalog/raw-photo-storage';
import { NextResponse } from 'next/server';
import { getSession, requireRole } from '@/lib/auth';
import { catalogImageType } from '@/lib/admin/image-format';
import { createSignedUploadUrl, removeCatalogueUpload, fetchCatalogueUpload, makeUploadPath, CATALOGUE_STAGING_BUCKET } from '@/lib/storage';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const maxBytes = 15 * 1024 * 1024;
const extensions: Record<string,string> = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'};
const error = (message:string,status:number) => NextResponse.json({error:message},{status});

async function readImage(response:Response):Promise<Buffer | null> {
  if (!response.body || Number(response.headers.get('content-length')) > maxBytes) return null;
  const reader = response.body.getReader();
  const chunks:Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > maxBytes) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}

export async function POST(request:Request) {
  const user = await getSession();
  if (!user || !requireRole(user,['ADMIN','SUPER_ADMIN','CONTENT_EDITOR'])) return error('Sign in as a catalogue editor.',401);
  if (request.headers.get('origin') !== new URL(request.url).origin) return error('Open the uploader from the admin window.',403);
  const data = await request.json().catch(()=>null);
  if (!data || typeof data.type!=='string' || !Object.hasOwn(extensions,data.type) ||
      !Number.isInteger(data.size) || data.size<1 || data.size>maxBytes) return error('Choose a supported image up to 15 MB.',400);
  const prefix = 'catalogue-intake/'+user.id+'/';
  try {
    if (data.action==='prepare') {
      if (typeof data.folder!=='string' || data.folder.length>160 || !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(data.folder)) return error('Invalid media folder.',400);
      const filename = String(data.name || 'photo').replace(/\.[^.]*$/, '').replace(/\./g,'_').slice(0,100) || 'photo';
      const path = makeUploadPath(data.folder,filename+'.'+extensions[data.type]);
      const upload = await createSignedUploadUrl(prefix+path,CATALOGUE_STAGING_BUCKET);
      return NextResponse.json({path,signedUrl:upload.signedUrl},{headers:{'Cache-Control':'no-store'}});
    }
    if (data.action!=='complete' || typeof data.path!=='string' || data.path.length>340 ||
      !/^(?:[\w-]+\/)+\d+-[a-z0-9]+-[\w-]+\.(jpg|png|webp|gif|avif)$/i.test(data.path) ||
      !data.path.endsWith('.'+extensions[data.type])) return error('Invalid photo reference.',400);
    const stage = prefix+data.path;
    const response = await fetchCatalogueUpload(stage);
    if (!response.ok) return error('The upload could not be read. Select the photo again.',409);
    const bytes = await readImage(response);
    if (!bytes || bytes.length !== data.size || catalogImageType(bytes) !== data.type) {
      await removeCatalogueUpload(stage);
      return error('The uploaded contents do not match the selected image.',400);
    }
    const saved = await saveCataloguePhoto(data.path,bytes,data.type);
    await removeCatalogueUpload(stage).catch(()=>console.warn('[catalogue.upload] Temporary photo cleanup pending'));
    return NextResponse.json({files:[{url:saved.url,path:saved.path}]});
  } catch { return error('The photo could not be saved. Select it again to retry.',502); }
}

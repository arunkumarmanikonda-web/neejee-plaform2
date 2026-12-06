import {getSession,requireRole} from '@/lib/auth';
import {fetchCatalogueUpload} from '@/lib/storage';
import {rawPhotoRoute,rawPhotoPath,studioPreviewPath} from '@/lib/catalog/raw-photo-reference';

export const dynamic='force-dynamic';
export async function GET(_request:Request,context:{params:Promise<{path:string[]}>}) {
  const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, noimageindex','X-Content-Type-Options':'nosniff'};
  const user=await getSession();
  if (!requireRole(user,['ADMIN','SUPER_ADMIN','CONTENT_EDITOR','MARKETING_MANAGER','MARKETING_OPERATOR'])) return new Response(null,{status:401,headers});
  const reference=rawPhotoRoute+(await context.params).path.join('/');
  const path=rawPhotoPath(reference) || studioPreviewPath(reference);
  if (!path) return new Response(null,{status:404,headers});
  const image=await fetchCatalogueUpload('raw/'+path);
  if (!image.ok) return new Response(null,{status:404,headers});
  return new Response(image.body,{headers:{...headers,'Content-Type':image.headers.get('content-type')||'application/octet-stream'}});
}

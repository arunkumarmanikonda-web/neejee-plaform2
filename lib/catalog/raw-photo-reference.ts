export const rawPhotoRoute = '/api/admin/raw-photos/';
export const isRawFolder = (path:string) => /^(?:products\/new|ai-photo-studio\/raw)(?:\/|$)/.test(path);
export function rawPhotoPath(url:string) {
  if (!url.startsWith(rawPhotoRoute)) return null;
  const path=url.slice(rawPhotoRoute.length);
  return isRawFolder(path) && /^[a-zA-Z0-9_/-]+\/[a-zA-Z0-9_.-]+$/.test(path) && !path.includes('..') ? path : null;
}
export function isSourcePhoto(url:unknown) {
  return typeof url==='string' && (url.includes(rawPhotoRoute) || /\/storage\/v1\/(?:object|render\/image)\/(?:public|sign|authenticated)\/[^/]+\/(?:raw\/)?(?:products\/new|ai-photo-studio\/raw)\//.test(url));
}

export function studioPreviewPath(url:string) {
  if (!url.startsWith(rawPhotoRoute)) return null;
  const path=url.slice(rawPhotoRoute.length);
  return /^(?:products\/[\w-]+\/creatives|catalogue-photography)\/[\w-]+\.jpg$/.test(path)?path:null;
}

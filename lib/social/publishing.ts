import { prisma } from '@/lib/prisma';
import { decryptToken } from './token-crypto';
import { GRAPH_VERSION } from './meta';
import { storagePathFromPublicUrl, uploadFile } from '@/lib/storage';
import sharp from 'sharp';

export const FILM_ID = 'neejee-first-look-v1';
export const firstLook = {
  id: FILM_ID, filename: 'Neejee · First Look', contentType: 'video/mp4',
  url: 'https://www.neejee.com/brand/social/first-look.mp4',
  caption: 'That little glance when someone notices your saree. The first Neejee edit is coming. Follow for the first look.\n\n#Neejee #IndianStyle',
};
export const portrait = { id: 'surkh-portrait', filename: 'Surkh courtyard portrait', url: 'https://www.neejee.com/brand/surkh-campaign/portrait-768.webp', contentType: 'image/webp', caption: '' };

export const studioTypes = ['image/jpeg', 'image/webp', 'image/png', 'video/mp4'];
export async function getCreative(id: string) {
  if (id === FILM_ID) return firstLook;
  if (id === portrait.id) return portrait;
  const asset = await prisma.asset.findFirst({ where: { id, folder: 'marketing-studio', contentType: { in: studioTypes } },
    select: { id: true, url: true, filename: true, contentType: true, caption: true } });
  if (!asset || !storagePathFromPublicUrl(asset.url)?.startsWith('marketing-studio/')) throw Error('Choose a saved Marketing Studio creative.');
  return asset;
}

export async function publishableUrl(asset: Awaited<ReturnType<typeof getCreative>>) {
  if (asset.contentType === 'video/mp4') return asset.url;
  const bytes = await readMedia(asset.url, 16 * 1024 * 1024);
  // Normalise format and fit wide or tall artwork into Instagram's supported feed ratios.
  const input = sharp(bytes).rotate();
  const { data, info } = await input.resize({ width: 1080 }).flatten({ background: '#faf5eb' }).jpeg({ quality: 91 }).toBuffer({ resolveWithObject: true });
  const height = Math.min(1350, Math.max(566, info.height));
  const output = height === info.height ? data : await sharp(data).resize(1080, height, { fit: 'contain', background: '#faf5eb' }).jpeg({ quality: 91 }).toBuffer();
  return (await uploadFile('marketing-studio/social/' + asset.id + '.jpg', output, 'image/jpeg')).url;
}

export async function readMedia(url: string, max: number) {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(40000), cache: 'no-store' });
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > max) throw Error('Media download unavailable or too large.');
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > max) { await reader.cancel(); throw Error('Media is too large.'); }
    chunks.push(value);
  }
  if (!bytes) throw Error('Empty media file.');
  return Buffer.concat(chunks);
}

export type Destination = { key: string; label: string; platform: 'facebook' | 'instagram'; id: string; encrypted: string };
export async function destinations(): Promise<Destination[]> {
  const connections = await prisma.socialConnection.findMany({
    where: { status: 'ACTIVE', OR: [{ tokenExpiresAt: null }, { tokenExpiresAt: { gt: new Date() } }] },
    orderBy: { updatedAt: 'desc' },
    select: { scopes: true, pages: { select: { pageId: true, pageName: true, pageAccessTokenEnc: true, tasks: true, linkedInstagramId: true } },
      instagramAccounts: { select: { instagramBusinessId: true, linkedPageId: true, username: true, canPublish: true } } },
  });
  const result = new Map<string, Destination>();
  for (const connection of connections) for (const page of connection.pages) {
    const encrypted = page.pageAccessTokenEnc;
    if (!encrypted || !page.tasks.some(t => ['CREATE_CONTENT','MANAGE','PROFILE_PLUS_CREATE_CONTENT','PROFILE_PLUS_FULL_CONTROL'].includes(t))) continue;
    const add = (platform: Destination['platform'], id: string, label: string) => {
      const key = platform + '/' + id;
      if (/^\d+$/.test(id) && !result.has(key)) result.set(key, { key, platform, id, label, encrypted });
    };
    if (connection.scopes.includes('pages_manage_posts')) add('facebook', page.pageId, page.pageName);
    const ig = connection.instagramAccounts.find(account => account.linkedPageId === page.pageId && account.instagramBusinessId === page.linkedInstagramId && account.canPublish);
    if (ig && connection.scopes.includes('instagram_content_publish')) add('instagram', ig.instagramBusinessId, ig.username ? '@' + ig.username : ig.instagramBusinessId);
  }
  return Array.from(result.values());
}

export class ProviderRejection extends Error {}
async function providerJson(response: Response) {
  const body = await response.json().catch(() => ({}));
  if (response.ok && !body.error) return body;
  const code = body?.error?.code || response.status;
  // A lost acknowledgement or server failure may follow a successful write.
  if (response.status >= 500) throw Error('Provider temporarily unavailable. Check the existing receipt.');
  throw new ProviderRejection('Provider declined the request (' + code + '). ' + String(body?.error?.message || body?.failure || '').replace(/https?:\/\/\S+|\b[A-Za-z0-9_-]{64,}\b/g,'[redacted]').slice(0,260));
}
export async function graph(target: Destination, path: string, params?: Record<string, string>) {
  const response = await fetch('https://graph.facebook.com/' + GRAPH_VERSION + '/' + path, {
    method: params ? 'POST' : 'GET', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + decryptToken(target.encrypted) },
    body: params ? new URLSearchParams(params) : undefined,
  });
  return providerJson(response);
}
export async function uploadReel(target: Destination, url: string, mediaUrl: string) {
  const upload = new URL(url);
  if (upload.origin !== 'https://rupload.facebook.com' || upload.username || upload.password) throw Error('Unrecognised Meta upload destination.');
  const body = await providerJson(await fetch(upload, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { Authorization: 'OAuth ' + decryptToken(target.encrypted), file_url: mediaUrl } }));
  if (!body.success) throw Error('Meta has not acknowledged the video upload.');
}
export function requireMetaId(id: unknown): string {
  if (typeof id !== 'string' || !/^[\d_]+$/.test(id)) throw Error('Meta has not returned a receipt.');
  return id;
}
export async function runway(path: string, payload?: Record<string, unknown>) {
  const key = process.env.RUNWAYML_API_SECRET?.trim();
  if (!key) throw Error('Set RUNWAYML_API_SECRET in the production server environment.');
  return providerJson(await fetch('https://api.dev.runwayml.com/v1/' + path, {
    method: payload ? 'POST' : 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + key, 'X-Runway-Version': '2024-11-06', 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  }));
}

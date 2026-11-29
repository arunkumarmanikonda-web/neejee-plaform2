import { createHash } from 'node:crypto';
import type { AdminAiTask } from '@prisma/client';
import { z } from 'zod';
import sharp from 'sharp';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { canBypassMarketing, canDraftMarketing } from '@/lib/marketing/roles';
import { prisma } from '@/lib/prisma';
import { uploadFile, storagePathFromPublicUrl, storageConfigured } from '@/lib/storage';
import { destinations, firstLook, getCreative, graph, portrait, ProviderRejection, publishableUrl, readMedia, requireMetaId, runway, studioTypes, uploadReel, type Destination } from '@/lib/social/publishing';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;
const surface = 'SOCIAL_STUDIO';
const db = prisma.adminAiTask;
const api = (error: string, status: number) => NextResponse.json({ error }, { status });
const receipt = ({ id, action, title, status, output, error }: AdminAiTask) => ({ id, action, title, status, output, error });
const config = () => Boolean(process.env.RUNWAYML_API_SECRET?.trim() && storageConfigured());
const uuid = z.string().uuid();
const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('generate'), format: z.enum(['image','video']).default('video'), frame: z.string().min(1).max(150), prompt: z.string().trim().min(8).max(1000), requestId: uuid }),
  z.object({ action: z.literal('publish'), creative: z.string().min(1).max(150), target: z.string().regex(/^(facebook|instagram)\/\d+$/), caption: z.string().trim().min(1).max(2200) }),
  z.object({ action: z.literal('retry'), id: z.string().regex(/^social_[0-9a-f]{64}$/) }),
  z.object({ action: z.literal('refresh'), id: z.string().regex(/^social_[0-9a-f]{64}$/) }),
]);
export async function GET() {
  const user = await getSession();
  if (!canDraftMarketing(user)) return api('Marketing access required.', 403);
  const [targets, saved, tasks] = await Promise.all([
    destinations(), prisma.asset.findMany({ where: { folder: 'marketing-studio', contentType: { in: studioTypes } },
      select: { id: true, filename: true, url: true, contentType: true, caption: true }, take: 100, orderBy: { createdAt: 'desc' } }),
    db.findMany({ where: { surface }, orderBy: { updatedAt: 'desc' }, take: 30 }),
  ]);
  return NextResponse.json({ targets: targets.map(({ key, label, platform }) => ({ key, label, platform })),
    creatives: [firstLook, portrait, ...saved.filter(a => storagePathFromPublicUrl(a.url)?.startsWith('marketing-studio/'))],
    jobs: tasks.map(receipt), canPublish: canBypassMarketing(user), runwayReady: config() });
}
const put = (id: string, status: string, output: Record<string,string>, error: string | null = null) =>
  db.update({ where: { id }, data: { status, output, error } });
const locked = async (id: string, status: string, next: string) =>
  (await db.updateMany({ where: { id, status }, data: { status: next, error: null } })).count === 1;
const read = (id: string) => db.findUniqueOrThrow({ where: { id } });
function key(...parts: string[]) { return 'social_' + createHash('sha256').update(JSON.stringify(parts)).digest('hex'); }
async function start(id: string, action: string, title: string, userId: string, data: Record<string,string>) {
  const inserted = await db.createMany({ data: [{ id, surface, action, title, createdByUserId: userId, input: data, status: 'SUBMITTING' }], skipDuplicates: true });
  return inserted.count === 1;
}
async function refreshRunway(job: AdminAiTask) {
  if (job.status !== 'GENERATING') return job;
  const out = job.output as Record<string,string>;
  const result = await runway('tasks/' + encodeURIComponent(out.taskId));
  if (['FAILED','CANCELLED','CANCELED'].includes(result.status)) return put(job.id, 'FAILED', out, String(result.failureCode || 'Runway could not complete this shot.'));
  if (result.status !== 'SUCCEEDED') return job;
  const source = new URL(result.output[0]);
  if (source.protocol !== 'https:' || source.username || source.password) throw Error('Runway returned an invalid media URL.');
  // Asset ID and object path are stable across concurrent refreshes, including partial saves.
  const image = out.format === 'image';
  const raw = await readMedia(source.href, (image ? 24 : 70)*1024*1024);
  if (!image && raw.subarray(4,8).toString() !== 'ftyp') throw Error('Runway returned an unsupported video.');
  const bytes = image ? await sharp(raw).rotate().jpeg({ quality: 93 }).toBuffer() : raw;
  const extension = image ? '.jpg' : '.mp4';
  const contentType = image ? 'image/jpeg' : 'video/mp4';
  const media = await uploadFile('marketing-studio/runway/' + job.id + extension, bytes, contentType);
  const asset = await prisma.asset.upsert({ where: { id: job.id }, update: {}, create: {
    id: job.id, url: media.url, filename: 'Runway ' + job.createdAt.toISOString().slice(0,16) + extension, size: bytes.length,
    contentType, folder: 'marketing-studio', tags: ['runway'], uploadedBy: job.createdByUserId } });
  return put(job.id, 'READY', { ...out, assetId: asset.id });
}
async function refreshPost(job: AdminAiTask, target: Destination) {
  const out = (job.output || {}) as Record<string,string>;
  if (!out.mediaId || !['PROCESSING','PUBLISHING','CHECK_META'].includes(job.status)) return job;
  if (target.platform === 'facebook') {
    const result = await graph(target, out.mediaId + '?fields=status');
    const phase = result.status?.publishing_phase;
    if (phase?.publish_status === 'published' || (phase?.status === 'complete' || phase?.status === 'completed') && !phase?.publish_status) {
      return put(job.id,'PUBLISHED', { ...out, postId: out.mediaId, permalink: 'https://www.facebook.com/reel/' + out.mediaId });
    }
    if (phase?.status === 'error' || ['error','upload_failed','expired'].includes(result.status?.video_status)) return put(job.id,'FAILED',out,'Meta reported a failed reel. Review the video and Page permissions.');
    return job;
  }
  const state = await graph(target, out.mediaId + '?fields=status_code');
  if (state.status_code === 'PUBLISHED') return put(job.id,'PUBLISHED',out);
  if (['ERROR','EXPIRED'].includes(state.status_code)) return put(job.id,'FAILED',out,'Instagram reported ' + state.status_code.toLowerCase() + '.');
  if (state.status_code !== 'FINISHED' || job.status !== 'PROCESSING' || !await locked(job.id,'PROCESSING','PUBLISHING')) return read(job.id);
  try {
    const result = await graph(target, target.id + '/media_publish', { creation_id: out.mediaId });
    return put(job.id,'PUBLISHED',{ ...out, postId: requireMetaId(result.id) });
  } catch (e) {
    return put(job.id,e instanceof ProviderRejection ? 'FAILED' : 'CHECK_META',out,e instanceof Error ? e.message : 'Check the Meta receipt.');
  }
}
async function publish(jobId: string, target: Destination, mediaUrl: string, video: boolean, caption: string) {
  let out: Record<string,string> = {};
  try {
    if (target.platform === 'instagram') {
      const result = await graph(target, target.id + '/media', video ? { video_url: mediaUrl, media_type: 'REELS', share_to_feed: 'true', caption } : { image_url: mediaUrl, caption });
      return put(jobId,'PROCESSING',{ mediaId: requireMetaId(result.id) });
    }
    if (!video) {
      const result = await graph(target,target.id + '/photos',{ url: mediaUrl, caption, published: 'true' });
      return put(jobId,'PUBLISHED',{ postId: requireMetaId(result.post_id || result.id) });
    }
    const endpoint = target.id + '/video_reels';
    const result = await graph(target, endpoint, { upload_phase: 'start' });
    out = { mediaId: requireMetaId(result.video_id) };
    await put(jobId,'UPLOADING',out);
    await uploadReel(target, result.upload_url, mediaUrl);
    await put(jobId,'PUBLISHING',out);
    const finish = await graph(target, endpoint, { upload_phase: 'finish', video_id: out.mediaId, video_state: 'PUBLISHED', description: caption });
    if (!finish.success) throw Error('Meta has not acknowledged publication. Check the existing receipt.');
    return put(jobId,'PROCESSING',out);
  } catch (e) {
    return put(jobId,e instanceof ProviderRejection ? 'FAILED' : 'CHECK_META',out,e instanceof Error ? e.message : 'Check Meta for the previous attempt.');
  }
}
export async function POST(req: Request) {
  const user = await getSession();
  if (!user || !canDraftMarketing(user)) return api('Marketing access required.', 403);
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) return api('Invalid request origin.',403);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return api('Check the creative, destination and text and try again.',400);
  const body = parsed.data;
  try {
    let job: AdminAiTask;
    if (body.action === 'generate') {
      if (!config()) return api('Configure the Runway API key and Marketing Studio storage first.',503);
      const frame = await getCreative(body.frame);
      if (!frame.contentType?.startsWith('image/')) return api('Select a still image as the starting frame.',400);
      const id = key('runway',user.id,body.requestId);
      if (await start(id,'RUNWAY','Runway · ' + body.prompt.slice(0,70),user.id,{ prompt:body.prompt,frame:body.frame,format:body.format })) {
        try {
          const result = body.format === 'image'
            ? await runway('text_to_image',{ model:'gen4_image',promptText:'@neejee ' + body.prompt,referenceImages:[{uri:frame.url,tag:'neejee'}],ratio:'1080:1080' })
            : await runway('image_to_video',{ model:'gen4_turbo',promptImage:frame.url,promptText:body.prompt,ratio:'720:1280',duration:5 });
          const taskId = uuid.parse(result.id);
          await put(id,'GENERATING',{ taskId,format:body.format });
        } catch (e) {
          await put(id,e instanceof ProviderRejection ? 'FAILED' : 'CHECK_RUNWAY',{},e instanceof Error ? e.message : 'Check the Runway workspace.');
        }
      }
      job = await read(id);
    } else if (body.action === 'publish') {
      if (!canBypassMarketing(user)) return api('Direct publishing requires an administrator.',403);
      const target = (await destinations()).find(t => t.key === body.target);
      if (!target) return api('Connect the destination with publishing permission first.',409);
      const asset = await getCreative(body.creative);
      const id = key('publish',target.key,asset.id);
      // Each creative has one release per external account, including across reconnects.
      if (await start(id,'PUBLISH',target.platform + ' · ' + target.label + ' · ' + (asset.filename || asset.id),user.id,{ target:target.key,creative:asset.id,caption:body.caption })) {
        let url: string;
        try { url = await publishableUrl(asset); }
        catch { await put(id,'FAILED',{},'Could not prepare the selected media.'); return api('Could not prepare media for Meta.',422); }
        await publish(id,target,url,asset.contentType === 'video/mp4',body.caption);
      }
      job = await read(id);
    } else {
      job = await read(body.id);
      if (job.surface !== surface) return api('Unknown receipt.',404);
      if (body.action === 'retry' && (job.action !== 'PUBLISH' || job.status !== 'FAILED')) return api('Only a confirmed failed publication can be retried.',409);
      if (job.action === 'RUNWAY') job = await refreshRunway(job);
      else {
        if (!canBypassMarketing(user)) return api('Direct publishing requires an administrator.',403);
        const target = (await destinations()).find(t => t.key === (job.input as Record<string,string>).target);
        if (!target) return api('Reconnect the original Meta account to check its receipt.',409);
        if (body.action === 'retry') {
          const saved = job.input as Record<string,string>;
          const asset = await getCreative(saved.creative);
          const url = await publishableUrl(asset);
          if (await locked(job.id,'FAILED','SUBMITTING')) job = await publish(job.id,target,url,asset.contentType === 'video/mp4',saved.caption);
          else job = await read(job.id);
        } else job = await refreshPost(job,target);
      }
    }
    return NextResponse.json({ job: receipt(job) });
  } catch (e) {
    return api(e instanceof Error && !('clientVersion' in e) ? e.message : 'Studio could not retrieve that receipt.',502);
  }
}

'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

type Creative = { id: string; filename: string | null; url: string; contentType: string; caption: string | null };
type Job = { id: string; title: string; status: string; action: string; error?: string; output?: { postId?: string; mediaId?: string; permalink?: string } };
type Studio = { creatives: Creative[]; targets: { key: string; platform: string; label: string }[]; jobs: Job[]; runwayReady: boolean; canPublish: boolean };
const endpoint = '/api/admin/marketing-studio/social';
const field = 'mt-1 w-full rounded border border-kohl/25 bg-white p-2 text-sm';
const button = 'rounded bg-kohl text-white px-4 py-2 text-sm disabled:opacity-40';
const pending = ['GENERATING','PROCESSING','PUBLISHING'];
export default function SocialPublishing({ revision }: { revision: number }) {
  const [studio, setStudio] = useState<Studio>();
  const [creativeId, select] = useState('neejee-first-look-v1');
  const [frame, setFrame] = useState('surkh-portrait');
  const [target, setTarget] = useState('');
  const [caption, setCaption] = useState('');
  const [format, setFormat] = useState<'image' | 'video'>('video');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef<{ signature: string; id: string }>();
  const initialised = useRef(false);
  const load = useCallback(async () => {
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (!res.ok) throw Error('Could not load the social studio. Refresh to try again.');
    const data: Studio = await res.json();
    setStudio(data);
    if (!initialised.current) { setCaption(data.creatives[0]?.caption || ''); initialised.current = true; }
  }, []);
  useEffect(() => { load().catch(e => setError(e.message)); }, [load, revision]);
  const run = useCallback(async (body: object) => {
    const res = await fetch(endpoint, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || 'Studio request failed.');
    return result.job as Job;
  }, []);
  useEffect(() => {
    if (!studio || busy) return;
    const jobs = studio.jobs.filter(j => pending.includes(j.status) && (j.action === 'RUNWAY' || studio.canPublish));
    if (!jobs.length) return;
    const timer = window.setTimeout(async () => {
      try { await Promise.all(jobs.slice(0,5).map(j => run({ action:'refresh',id:j.id }))); await load(); }
      catch (e) { setError(e instanceof Error ? e.message : 'Check the receipt again.'); }
    }, 12000);
    return () => clearTimeout(timer);
  }, [studio, busy, load, run]);
  async function act(body: object) {
    setBusy(true); setError('');
    try { await run(body); await load(); generation.current = undefined; }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not contact the studio.'); }
    finally { setBusy(false); }
  }
  function generate() {
    const signature = JSON.stringify([format,frame,prompt]);
    if (generation.current?.signature !== signature) generation.current = { signature, id: crypto.randomUUID() };
    return act({ action:'generate', format, frame, prompt, requestId:generation.current.id });
  }
  const creative = studio?.creatives.find(c => c.id === creativeId);
  return <section className="rounded-lg border border-kohl/15 bg-white p-5 space-y-4" aria-label="Social publishing">
    <div className="flex flex-wrap justify-between gap-2 items-baseline">
      <h2 className="font-display text-2xl">Social publishing</h2>
      <Link className="text-sm text-banarasi underline" href="/admin/integrations/meta">Manage Meta accounts</Link>
    </div>
    {error && <p role="alert" className="text-sm text-red-800">{error} <button onClick={() => load().then(() => setError('')).catch(e => setError(e.message))} className="underline">Refresh studio</button></p>}
    {!studio ? <p aria-live="polite">Loading creatives…</p> : <>
      <div className="grid gap-6 md:grid-cols-[180px_1fr]">
        <div className="aspect-[9/16] overflow-hidden rounded bg-beige">
          {creative?.contentType === 'video/mp4' ? <video key={creative.url} controls playsInline preload="metadata" src={creative.url} aria-label={creative.filename || 'Video preview'} className="h-full w-full object-contain" />
            : creative && <img src={creative.url} alt={creative.filename || 'Creative preview'} className="h-full w-full object-contain" />}
        </div>
        <div className="space-y-3">
          <label className="block text-sm">Creative<select className={field} value={creativeId} onChange={e => { select(e.target.value); setCaption(studio.creatives.find(c => c.id === e.target.value)?.caption || ''); }}>
            {studio.creatives.map(c => <option key={c.id} value={c.id}>{c.filename || c.id}</option>)}</select></label>
          <label className="block text-sm">Caption<textarea rows={3} className={field} maxLength={2200} value={caption} onChange={e => setCaption(e.target.value)} /></label>
          <label className="block text-sm">Publish to<select className={field} value={target} onChange={e => setTarget(e.target.value)}>
            <option value="">Choose a destination</option>{studio.targets.map(t => <option value={t.key} key={t.key}>{t.platform === 'instagram' ? 'Instagram' : 'Facebook'} · {t.label}</option>)}</select></label>
          {!studio.targets.length && <p className="text-sm">Connect a Facebook Page or a linked Instagram professional account with posting access.</p>}
          {!studio.canPublish && <p className="text-sm">An administrator can release this creative.</p>}
          <button className={button} disabled={busy || !studio.canPublish || !target || !caption.trim()} onClick={() => act({ action:'publish',creative:creativeId,target,caption })}>Publish publicly</button>
        </div>
      </div>
      <details className="rounded border border-kohl/15 p-3">
        <summary className="cursor-pointer font-medium">Generate with Runway</summary>
        <div className="space-y-3 mt-3">
          <label className="block text-sm">Format<select className={field} value={format} onChange={e => setFormat(e.target.value === 'image' ? 'image' : 'video')}><option value="video">Vertical reel · 5 seconds</option><option value="image">Square feed image</option></select></label>
          <label className="block text-sm">Reference image<select className={field} value={frame} onChange={e => setFrame(e.target.value)}>
            {studio.creatives.filter(c => c.contentType.startsWith('image/')).map(c => <option key={c.id} value={c.id}>{c.filename || c.id}</option>)}</select></label>
          <label className="block text-sm">{format === 'video' ? 'Describe the movement' : 'Describe the image'}<textarea rows={2} className={field} maxLength={1000} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="The camera follows the pallu as she turns towards the courtyard light." /></label>
          {!studio.runwayReady && <p className="text-sm">The server needs a Runway developer API key and configured media storage to generate new creatives here.</p>}
          <button className={button} disabled={busy || !studio.runwayReady || prompt.trim().length < 8} onClick={generate}>{format === 'video' ? 'Generate reel' : 'Generate image'} · uses Runway credits</button>
        </div>
      </details>
      {studio.jobs.length > 0 && <div aria-live="polite"><h3 className="font-medium mb-2">Recent activity</h3>
        <ul className="divide-y">{studio.jobs.map(j => <li key={j.id} className="py-2 text-sm">
          <strong>{j.title}</strong> · {j.status.replaceAll('_',' ').toLowerCase()}
          {j.output?.postId && <span> · Meta ID {j.output.postId}</span>}
          {j.output?.permalink && <a className="ml-2 underline" href={j.output.permalink} target="_blank" rel="noreferrer">View reel</a>}
          {j.error && <p>{j.error}</p>}
          {(pending.includes(j.status) || j.status === 'CHECK_META') && (j.action === 'RUNWAY' || studio.canPublish) && <button className="underline" disabled={busy} onClick={() => act({ action:'refresh',id:j.id })}>Check receipt</button>}
          {j.status === 'FAILED' && j.action === 'PUBLISH' && studio.canPublish && <button className="underline" disabled={busy} onClick={() => act({action:'retry',id:j.id})}>Retry failed publication</button>}
        </li>)}</ul></div>}
    </>}
  </section>;
}

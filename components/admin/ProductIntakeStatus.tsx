'use client';
import { recommendedPhotoIds } from '@/lib/ai-photo-studio/selection';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
type Job = {status:string;variantCount:number;gallerySpec?:unknown;errorMessage?:string;galleryReview?:{status:string;cover?:string;items?:{id:string;verdict:string;reason:string}[]}; variants:{id:string;url:string;decision?:string;sceneNote?:string | null}[]};
export function ProductIntakeStatus({productId,openStudio,banner=false,onSelect,selected,onApply,saving=false}:{onApply?:()=>void;saving?:boolean;onSelect?:(ids:string[])=>void;selected?:string[];productId:string;openStudio:()=>void;banner?:boolean}) {
  const endpoint = '/api/admin/products/' + encodeURIComponent(productId) + '/photo-intake' + (banner ? '?asset=banner' : '');
  const [job,setJob] = useState<Job | null>(null);
  const [scheduled,setScheduled] = useState(false);
  const [message,setMessage] = useState('');
  const [canReview,setCanReview] = useState(false);
  const [retrying,setRetrying] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    let current = true, timer:ReturnType<typeof setTimeout> | undefined, started = false;
    async function check() {
      try {
        const res = await fetch(endpoint,{cache:'no-store'});
        if (!res.ok) throw new Error();
        const {job:latest,canReview:reviewAllowed} = await res.json();
        if (!current) return;
        setJob(latest); setCanReview(!!reviewAllowed); setMessage('');
        if (!latest || !['QUEUED','RUNNING'].includes(latest.status)) return;
        if ((latest.status === 'QUEUED' || (latest.gallerySpec && latest.status==='RUNNING')) && !started) {
          started = true;
          // The queue and claim live on the server; closing the page leaves the draft intact.
          void fetch(endpoint,{method:'POST'}).catch(() => {}).finally(()=>{started=false;});
        }
      } catch {
        if (!current) return;
        setMessage('Your product is saved. Reconnecting to Photo Studio…');
      }
      if (current) timer=setTimeout(check,5000);
    }
    void check();
    return () => { current=false; live.current=false; clearTimeout(timer); };
  },[endpoint,refresh]);
  async function publishWhenReady() {
    try {
      const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({publishWhenReady:true})});
      if (!res.ok) throw Error();
      setScheduled(true);
    } catch {setMessage('Could not schedule publication. Please try again.');}
  }
  async function retry() {
    setRetrying(true); setMessage('');
    try {
      const res = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({retry:true})});
      if (!res.ok) throw new Error();
      if (live.current) setRefresh(n=>n+1);
    } catch { if (live.current) setMessage('Could not reach Photo Studio. Try again.'); }
    finally { if (live.current) setRetrying(false); }
  }
  if (!job && !message) return null;
  const recommended=recommendedPhotoIds(job?.galleryReview,job?.variants??[]);
  const chosen=selected??(onApply?[]:recommended);
  const completed=job?.status==='COMPLETED';
  return <section className="mt-4 p-4 bg-beige" aria-label={banner ? "Homepage banner" : "Product photography"}>
    <p className="label text-mitti mb-1">{banner ? "Homepage banner" : "Listing photos"}</p>
    <p className="font-ui text-sm" role="status">{message || (completed && job?.variants.length && job.variants.every(v=>v.decision==='ARCHIVED') ? 'Earlier views were withdrawn. Open Photo Studio to review the correction.' : completed ? 'Creative options are ready for review.' :
      job?.status==='QUEUED' ? 'Product saved. Photography is queued.' : job?.status==='RUNNING' || retrying ? (job?.variants.length || 0)+' of '+(job?.variantCount || 1)+' views saved. Photography and review continue if you close this page.' :
      job?.errorMessage || 'Your original photographs are saved. You can retry the missing views.')}</p>
    {onApply && canReview && job?.gallerySpec!=null && ['QUEUED','RUNNING'].includes(job.status) && <button type="button" className="btn-outline" disabled={scheduled || (job.gallerySpec as {publication?:{status:string}}).publication?.status==='requested'} onClick={publishWhenReady}>
      {scheduled || (job.gallerySpec as {publication?:{status:string}}).publication?.status==='requested' ? 'AI selection scheduled for publication' : 'Publish the AI selection when ready'}
    </button>}
    {job?.galleryReview?.status==='unavailable' && <p className="font-ui text-sm">Visual review unavailable. Inspect the saved images against the originals.</p>}
    {!!job?.variants.length && <div className="flex gap-2 flex-wrap mt-2">{job.variants.filter(v=>v.decision!=='ARCHIVED').map(v=>{
      const check=job.galleryReview?.items?.find(x=>x.id===v.id);
      return <figure className="w-32" key={v.id}><img loading="lazy" decoding="async" className="w-full h-32 object-contain" src={v.url} alt={v.sceneNote || 'Creative option'}/>
        {onSelect && canReview && <label className="block font-ui text-xs"><input type="checkbox" checked={chosen.includes(v.id)} onChange={e=>onSelect(e.target.checked?[...chosen,v.id]:chosen.filter(id=>id!==v.id))}/> {onApply?'Use in live gallery':'Use on publish'}</label>}
        <figcaption className="font-ui text-xs">{v.sceneNote}{job.galleryReview?.cover===v.id ? ' · Suggested cover' : check?.verdict==='check' ? ' · Check fidelity' : ''}{check && <span className="block text-mitti">{check.reason}</span>}</figcaption></figure>;
    })}{onSelect && canReview && recommended.length>0 && <button type="button" className="btn-outline" onClick={()=>onSelect(recommended)}>Select recommended views</button>}{onApply && canReview && chosen.length>0 && <button type="button" className="btn-primary" disabled={saving} onClick={onApply}>Apply selected photos to storefront</button>}{!banner && canReview && <button type="button" className="btn-outline" onClick={openStudio}>Review in Photo Studio</button>}</div>}
    {banner && job && <Link className="btn-outline mt-2 inline-block" href={'/admin/banners?draft='+encodeURIComponent('product-banner-'+productId)}>Review banner</Link>}
    {job?.status==='FAILED' && <button type="button" className="btn-outline mt-2" disabled={retrying} onClick={retry}>{retrying?'Retrying…':'Retry missing views'}</button>}
  </section>;
}

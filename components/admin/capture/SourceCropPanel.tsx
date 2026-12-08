'use client';
import {useState} from 'react';
import {guidedPhotoLabel} from '@/lib/product-capture/frames';

export default function SourceCropPanel({jobId,sources,onSaved}:{
  jobId:string;sources:string[];onSaved:()=>Promise<void>;
}) {
  const [choice,setChoice]=useState('');
  const [width,setWidth]=useState(70), [height,setHeight]=useState(70);
  const [horizontal,setHorizontal]=useState(50), [vertical,setVertical]=useState(50);
  const [saving,setSaving]=useState(false), [message,setMessage]=useState('');
  const source=sources.includes(choice)?choice:sources[0];
  if (!source) return null;
  const left=(100-width)*horizontal/100, top=(100-height)*vertical/100;
  async function save() {
    setSaving(true);
    setMessage('');
    try {
      const res=await fetch('/api/admin/ai-photo-studio/jobs/'+encodeURIComponent(jobId)+'/source-crop',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({source,box:{left:Math.round(left*100),top:Math.round(top*100),width:width*100,height:height*100}}),
      });
      const data=await res.json();
      if (!res.ok) throw Error(data.error||'Could not save this detail.');
      await onSaved();
      setMessage(data.decision==='REJECTED' || data.decision==='ARCHIVED'?'This crop was previously withdrawn. Choose a different frame.':
        data.decision==='APPROVED'?'This crop is already approved.':'Private detail saved. Compare it with the original, then select it along with the listing photos you want to keep.');
    } catch(error) {setMessage(error instanceof Error?error.message:'Could not save this detail.');}
    finally {setSaving(false);}
  }
  return <details className="my-4 border border-mitti/25 p-3" open>
    <summary className="cursor-pointer font-medium">Create a detail from an original</summary>
    <p className="my-2 text-sm">Frame the area to keep. This uses the photographed fabric and costs no AI credits. A worn view needs a photograph of the saree being worn.</p>
    <label className="block text-sm">Source photograph
      <select className="block w-full my-2 border p-2" value={source} onChange={e=>{setChoice(e.target.value);setMessage('');}}>
        {sources.map((url,i)=><option key={url} value={url}>{i+1}. {guidedPhotoLabel(url)??'Original photograph'}</option>)}
      </select>
    </label>
    <div className="relative inline-block max-w-full overflow-hidden align-top">
      <img src={source} alt="Original photograph for the detail crop" className="block max-h-80 max-w-full w-auto" />
      <div aria-hidden="true" className="pointer-events-none absolute border-2 border-white"
        style={{left:left+'%',top:top+'%',width:width+'%',height:height+'%',boxShadow:'0 0 0 100vmax rgb(0 0 0 / 0.55)'}}/>
    </div>
    <div className="grid grid-cols-2 gap-3 my-3">
      {[{label:'Crop width',v:width,set:setWidth,min:1,max:99},{label:'Crop height',v:height,set:setHeight,min:1,max:100},
        {label:'Horizontal position',v:horizontal,set:setHorizontal,min:0,max:100},{label:'Vertical position',v:vertical,set:setVertical,min:0,max:100}].map(c=>
        <label key={c.label} className="text-sm">{c.label} · {c.v}%
          <input className="block w-full" type="range" aria-label={c.label} min={c.min} max={c.max} value={c.v} onChange={e=>{c.set(Number(e.target.value));setMessage('');}} />
        </label>)}
    </div>
    <button type="button" disabled={saving} onClick={save} className="btn-outline">{saving?'Saving detail…':'Save private detail'}</button>
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
  </details>;
}

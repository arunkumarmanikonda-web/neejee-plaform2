'use client';
import { useRef, useState } from 'react';
import { ImageUploader } from './ImageUploader';
import CategoryPicker, { type CategoryPickerValue } from './CategoryPicker';

export function RawProductIntake({images,onImages,onCreated}:{
  images:string[]; onImages:(images:string[])=>void; onCreated:(id:string)=>void;
}) {
  const [notes,setNotes]=useState('');
  const [category,setCategory]=useState<CategoryPickerValue>(null);
  const [banner,setBanner]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [drafting,setDrafting]=useState(false);
  const [error,setError]=useState('');
  const [chooseCategory,setChooseCategory]=useState(false);
  const key=useRef('');
  const submitting=useRef(false);
  async function draft(e:React.FormEvent) {
    e.preventDefault();
    if (submitting.current || uploading || !images.length || !notes.trim()) return;
    submitting.current=true;
    setDrafting(true); setError('');
    key.current ||= crypto.randomUUID();
    try {
      const response=await fetch('/api/admin/products',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({mode:'raw-intake',creationKey:key.current,images,notes,categoryId:category?.id,includeBanner:banner})});
      const data=await response.json();
      if (!response.ok) {
        if (response.status===422) setChooseCategory(true);
        throw new Error(data.error || 'The draft could not be saved.');
      }
      onCreated(data.product.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach the product editor. Try again.');
      submitting.current=false; setDrafting(false);
    }
  }
  return <form onSubmit={draft} className="mt-6 max-w-4xl">
    <fieldset disabled={drafting} className="space-y-5 bg-ivory border border-mitti/20 p-4 sm:p-6">
      <ImageUploader compactCapture captureCategory={category?.label || notes.slice(0,160)} images={images} onChange={onImages} folder="products/new" max={10} label="Raw product photos" onBusyChange={setUploading}/>
      <div>
        <label htmlFor="raw-product-notes" className="label text-mitti block mb-2">Product notes</label>
        <textarea id="raw-product-notes" required maxLength={6000} rows={4} value={notes} onChange={e=>setNotes(e.target.value)}
          placeholder="What is the piece? Add any known material, measurements, origin, and the sizes or colours you offer."
          className="w-full p-3 border border-mitti/30 bg-white font-ui text-sm"/>
      </div>
      <details open={chooseCategory} onToggle={e=>setChooseCategory(e.currentTarget.open)}>
        <summary className="font-ui text-sm text-mitti cursor-pointer">Choose a category yourself (optional)</summary>
        <CategoryPicker value={category} onChange={setCategory} allowAiCreate={false}/>
      </details>
      <label className="flex items-center gap-2 font-ui text-sm">
        <input type="checkbox" checked={banner} onChange={e=>setBanner(e.target.checked)}/> Also draft a wide homepage banner
      </label>
      <p className="font-ui text-sm text-mitti">AI prepares an editable listing, SKU, card copy, SEO and styled photos. You review the draft and enter pricing and stock before publishing.</p>
      <button type="submit" disabled={drafting || uploading || !images.length || !notes.trim()} className="btn-primary disabled:opacity-50">
        {drafting ? 'Preparing draft…' : 'Draft with AI'}
      </button>
      {drafting && <p role="status" className="font-ui text-sm">Reading your photos and notes…</p>}
      {error && <p role="alert" className="font-ui text-sm text-madder">{error}</p>}
    </fieldset>
  </form>;
}

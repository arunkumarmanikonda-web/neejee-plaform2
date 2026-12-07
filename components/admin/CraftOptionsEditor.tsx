'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Piece = {id:string; name:string; sku:string; status:string; material:string|null};
type Choices = {anchor:{name:string; craft:string|null}; members:Piece[]; candidates:Piece[]};

export function CraftOptionsEditor({id}:{id:string}) {
  const endpoint = '/api/admin/products/'+encodeURIComponent(id)+'/craft-options';
  const [data,setData] = useState<Choices|null>(null);
  const [query,setQuery] = useState('');
  const [revision,refresh] = useState(0);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(endpoint+'?q='+encodeURIComponent(query),{cache:'no-store',signal:controller.signal});
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Unable to read the catalogue.');
        setData(result);
        setError('');
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Unable to load pieces.');
      }
    },query ? 180 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  },[endpoint,query,revision]);
  async function change(action:'link'|'unlink', piece:Piece) {
    if (saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,productId:piece.id})});
      if (!response.ok) throw new Error((await response.json()).error || 'Could not save this change.');
      setNotice(piece.name+(action==='link'?' linked.':' unlinked.'));
      refresh(n => n+1);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save this change.'); }
    finally { setSaving(false); }
  }
  function list(pieces:Piece[],action:'link'|'unlink') {
    return <ul className="divide-y divide-mitti/20">{pieces.map(piece =>
      <li key={piece.id} className="flex items-center justify-between gap-3 py-3">
        <div><Link className="underline" href={'/admin/products/'+encodeURIComponent(piece.id)}>{piece.name}</Link>
          <div className="font-ui text-xs text-mitti">{[piece.material,piece.sku,piece.status].filter(Boolean).join(' · ')}</div></div>
        <button type="button" className="btn-outline" disabled={saving} aria-label={(action==='link'?'Link ':'Unlink ')+piece.name}
          onClick={()=>change(action,piece)}>{action==='link'?'Link':'Unlink'}</button>
      </li>)}</ul>;
  }
  return <section className="bg-beige p-5 space-y-4">
    <h2 className="font-display text-2xl">Similar pieces</h2>
    {error && <p role="alert">{error} <button type="button" className="underline" onClick={()=>refresh(n=>n+1)}>Retry</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!data && !error && <p role="status">Loading pieces…</p>}
    {data && <>
      {data.anchor.craft?.trim() ? <>
        <p>Choose which {data.anchor.craft} pieces shoppers can browse together. Each has its own photos, price and stock.</p>
        <Link className="btn-outline inline-block" href={'/admin/products/new?optionOf='+encodeURIComponent(id)}>Upload another {data.anchor.craft} piece</Link>
      </> : <p>Save the craft in Basic information to add similar pieces.</p>}
      <h3 className="font-display text-xl">Linked pieces</h3>
      {data.members.length ? list(data.members,'unlink') : <p>No pieces linked yet.</p>}
      {data.anchor.craft?.trim() && <>
        <label className="block">Find an existing {data.anchor.craft} piece
          <input type="search" className="input w-full mt-1" placeholder="Search by name or SKU" value={query} onChange={e=>setQuery(e.target.value)}/>
        </label>
        {data.candidates.length ? list(data.candidates,'link') : <p>No matching pieces available to link.</p>}
        <p className="text-sm text-mitti">Linked drafts appear in the shop once published and eligible for the catalogue.</p>
      </>}
    </>}
  </section>;
}

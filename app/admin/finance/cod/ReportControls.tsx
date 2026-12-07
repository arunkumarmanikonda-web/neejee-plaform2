'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function ReportControls({canPair}:{canPair:boolean}) {
  const router=useRouter();
  const [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [token,setToken]=useState('');
  async function upload(file:File) {
    setBusy(true);setMessage('');
    try {
      const res=await fetch('/api/admin/finance/cod/import',{method:'POST',body:file,headers:{'Content-Type':'text/csv'}});
      const data=await res.json();
      if(!res.ok) throw Error(data.error||'Import failed.');
      setMessage(data.duplicate?'This report was already imported.':data.rows+' rows processed, '+data.added+' new entries.');
      router.refresh();
    } catch(e){setMessage(e instanceof Error?e.message:'Import failed.');} finally {setBusy(false);}
  }
  async function pair() {
    try {
      const res=await fetch('/api/admin/finance/cod/pair',{method:'POST'});
      const data=await res.json();
      if(!res.ok) throw Error(data.error||'Pairing unavailable.');
      setToken(data.token);
    } catch(e){setMessage(e instanceof Error?e.message:'Pairing unavailable.');}
  }
  return <section className="my-6 space-y-2 border-y border-mitti/20 py-4">
    <label className="block">Import a Shiprocket CSV <input className="ml-2" type="file" accept=".csv,text/csv" disabled={busy}
      onChange={e=>{const file=e.target.files?.[0]; e.target.value=''; if(file) void upload(file);}}/></label>
    <p className="text-sm">Use the scheduled report for COD due. For payouts, upload the COD Remitted export with CRF, UTR, deductions and remitted amount. For a waybill-level settlement, include AWB, remitted amount and UTR. Bank matches use credits from Finance bank statements.</p>
    {canPair && <details onToggle={e=>{if(!e.currentTarget.open)setToken('');}}><summary>Connect scheduled reports</summary>
      <p className="my-2">In Shiprocket’s Report Scheduler, select Remittance Report and Webhook. Use this URL and the report token.</p>
      <code>https://www.neejee.com/api/webhooks/cod-report</code>
      <div>{token?<><label>Report token <input aria-label="Report token" autoComplete="off" spellCheck={false} type="text" readOnly value={token} onFocus={e=>e.target.select()}/></label> <button type="button" className="underline" onClick={async()=>{try {await navigator.clipboard.writeText(token);setMessage('Report token copied.');} catch {setMessage('Clipboard access is unavailable. Select the report token to copy it.');}}}>Copy report token</button> <button type="button" className="underline" onClick={()=>setToken('')}>Hide token</button></>:<button className="underline" type="button" onClick={pair}>Show report token</button>}</div>
    </details>}
    {message && <p role="status">{message}</p>}
  </section>;
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getPageSession } from '@/lib/admin/page-session';
import { canAdminFinance, canReadFinance, canWriteFinance } from '@/lib/finance/roles';
import { ReportControls } from './ReportControls';

export const dynamic='force-dynamic';
type Line={order_number:string|null;awb:string|null;shipment_status:string|null;expected:bigint|null;due:bigint|null;paid:bigint|null;utr:string|null;state:string};
const states=['Awaiting delivery','Awaiting remittance','Carrier remitted','Bank matched','Amount difference','Unmatched waybill','Conflicting evidence','Review return','Closed'];
const money=(v:bigint|null)=>v===null?'—':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(v)/100);
export default async function CodLedger({searchParams}:{searchParams:Promise<{q?:string;state?:string;page?:string}>}) {
  const user=await getPageSession();
  if(!canReadFinance(user)) redirect('/admin?error=no_finance_access');
  const params=await searchParams, q=(params.q||'').trim().slice(0,100), state=states.includes(params.state||'')?params.state!:'';
  const page=Math.max(1,Math.min(100000,Number.parseInt(params.page||'1',10)||1));
  const [rows,reports,totals,payouts]=await Promise.all([
    prisma.$queryRaw<Line[]>`SELECT * FROM public.shiprocket_cod_ledger WHERE (${state}='' OR state=${state})
      AND (${q}='' OR strpos(upper(concat_ws(' ',order_number,awb,utr)),upper(${q}))>0)
      ORDER BY created_at DESC NULLS FIRST,awb,order_number LIMIT 51 OFFSET ${(page-1)*50}`,
    prisma.$queryRaw<{source:string;received_at:Date;lines:number}[]>`SELECT DISTINCT ON (source) source,received_at,lines FROM public.shiprocket_cod_report ORDER BY source,received_at DESC`,
    prisma.$queryRaw<{outstanding:bigint;unverified:bigint;matched:bigint}[]>`SELECT
      coalesce(sum(coalesce(due,expected)) FILTER (WHERE state='Awaiting remittance'),0)::bigint outstanding,
      coalesce(sum(paid) FILTER (WHERE state='Carrier remitted'),0)::bigint unverified,
      coalesce(sum(paid) FILTER (WHERE state='Bank matched'),0)::bigint matched FROM public.shiprocket_cod_ledger`,
    prisma.$queryRaw<{crf:string;utr:string;gross:bigint|null;fees:bigint|null;net:bigint;method:string;status:string;reported_date:string;bank_state:string}[]>`SELECT * FROM public.shiprocket_cod_payouts
      WHERE (${q}='' OR strpos(upper(concat_ws(' ',crf,utr)),upper(${q}))>0)
      ORDER BY received_at DESC,crf LIMIT 51 OFFSET ${(page-1)*50}`
  ]);
  const href=(p:number)=>'?'+new URLSearchParams({q,state,page:String(p)});
  return <main className="max-w-7xl space-y-5"><h2 className="font-display text-3xl">Shiprocket COD ledger</h2>
    <dl className="flex flex-wrap gap-8">{[['Awaiting remittance',totals[0].outstanding],['Remitted, awaiting bank match',totals[0].unverified],['Matched to bank',totals[0].matched]].map(([label,value])=><div key={String(label)}><dt>{String(label)}</dt><dd className="text-xl">{money(value as bigint)}</dd></div>)}</dl>
    {reports.length?reports.map(r=><p key={r.source} className="text-sm">Last {r.source==='admin'?'file import':'scheduled report'} · {r.received_at.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · {r.lines} rows</p>):<p>No carrier reports received yet.</p>}
    {canWriteFinance(user) && <ReportControls canPair={canAdminFinance(user)}/>}
    <form className="flex flex-wrap gap-3"><input className="border p-2" aria-label="Search order, AWB or UTR" placeholder="Order, AWB, UTR or CRF" defaultValue={q} name="q"/>
      <select aria-label="Ledger status" className="border p-2" name="state" defaultValue={state}><option value="">All statuses</option>{states.map(s=><option key={s}>{s}</option>)}</select><button className="btn-outline">Filter</button></form>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Order / AWB','Shipment','Order total','Carrier due','Remitted','Bank UTR','Status'].map(s=><th className="p-2" key={s}>{s}</th>)}</tr></thead><tbody>{rows.slice(0,50).map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.order_number && <Link className="underline" href={'/admin/orders/'+encodeURIComponent(r.order_number)}>{r.order_number}</Link>}<div>{r.awb||'Awaiting AWB'}</div></td><td>{r.shipment_status||'—'}</td><td>{money(r.expected)}</td><td>{money(r.due)}</td><td>{money(r.paid)}</td><td>{r.utr||'—'}</td><td>{r.state}</td></tr>)}</tbody></table></div>
    {!rows.length && <p>No matching COD entries.</p>}
    <h3 className="font-display text-2xl">Carrier payouts</h3>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['CRF / date','UTR','COD available','Deductions','Net payout','Carrier status','Bank match'].map(s=><th className="p-2" key={s}>{s}</th>)}</tr></thead><tbody>
    {payouts.slice(0,50).map(p=><tr key={p.crf} className="border-t"><td className="p-2">{p.crf}<div>{p.reported_date}</div></td><td>{p.utr||'—'}</td><td>{money(p.gross)}</td><td>{money(p.fees)}</td><td>{money(p.net)}</td><td>{p.method} {p.status}</td><td>{p.bank_state}</td></tr>)}</tbody></table></div>
    {!payouts.length && <p>No matching payout records.</p>}
    <nav aria-label="Ledger pages" className="flex gap-6">{page>1 && <Link href={href(page-1)}>Previous</Link>}{(rows.length>50 || payouts.length>50) && <Link href={href(page+1)}>Next</Link>}</nav>
  </main>;
}

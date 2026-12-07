export type CodEvidence = { awb: string; orderRef: string; due: number | null; paid: number | null; utr: string };
export class ReportError extends Error {}
const limit = 3 * 1024 * 1024;

export async function readReportBody(body: ReadableStream<Uint8Array> | null) {
  if (!body) throw new ReportError('Empty report.');
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      throw new ReportError('Report exceeds 3 MB.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '');
}

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && c === ',') { row.push(cell.trim()); cell = ''; }
    else if (!quoted && (c === '\n' || c === '\r')) {
      if (c === '\r' && text[i+1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw new ReportError('An opening CSV quote has no closing quote.');
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function paise(value: string): number | null {
  if (!value || value === '-') return null;
  const rupees = value.replace(/^(INR|Rs\.?|₹)\s*/i,'').replaceAll(',','');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(rupees)) throw new ReportError('Invalid rupee amount.');
  const [whole, fraction = ''] = rupees.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2,'0'));
}
export function parseCodReport(csv: string): CodEvidence[] {
  const [header, ...rows] = csvRows(csv.replace(/^\uFEFF/,''));
  if (!header || rows.length > 15000) throw new ReportError('Use a CSV with up to 15,000 rows.');
  const names = header.map(x => x.toLowerCase().replace(/[^a-z0-9]/g,''));
  const col = (...keys: string[]) => names.findIndex(x => keys.includes(x));
  const awb = col('trackingnumber','awb','awbno','awbnumber','awbcode','airwaybillnumber');
  const order = col('orderid','orderno','ordernumber','channelorderid');
  const due = col('totalcoddue','codamount','codamountdue','amountdue','codcollectableamount');
  const paid = col('remittedamount','amountremitted','netremittedamount','codremitted','codremittedamount','netremittanceamount','remittanceamount');
  const ref = col('utr','utrno','utrnumber','bankutr','bankutrnumber','banktransactionid','banktransactionreference');
  if (awb < 0 || (due < 0 && (paid < 0 || ref < 0))) throw new ReportError('Include Tracking Number and Total COD Due, or AWB, Remitted Amount and UTR.');
  return rows.map((row, i) => {
    const get = (n: number) => row[n] || '';
    const waybill = get(awb);
    if (!/^[\w-]{3,64}$/.test(waybill) || /\d[eE][+\-]?\d/.test(waybill)) throw new ReportError('Invalid AWB on row '+(i+2)+'. Export identifiers as text.');
    const reference = get(ref).toUpperCase().replace(/\s/g,'');
    const reported = paise(get(paid)), expected = paise(get(due));
    const utr = ['', '-', 'NA','N/A','PENDING'].includes(reference) ? '' : reference;
    if (utr && !/^[A-Z0-9/-]{4,80}$/.test(utr)) throw new ReportError('Invalid bank reference on row '+(i+2)+'.');
    if (expected === null && (reported === null || !utr)) throw new ReportError('Missing amount or bank reference on row '+(i+2)+'.');
    return {awb:waybill, orderRef:get(order).slice(0,120), due:expected, paid:utr ? reported : null, utr:reported === null ? '' : utr};
  });
}

export function allowedReportUrl(value: unknown) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host=url.hostname;
    const carrier = host==='shiprocket.in' || host.endsWith('.shiprocket.in');
    const bucket = /^kr-multichannel\.s3([.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host)
      || (/^s3([.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host) && url.pathname.startsWith('/kr-multichannel/'));
    return carrier || bucket ? url : null;
  } catch { return null; }
}

export type CodTransfer = {crf:string;utr:string;gross:number|null;fees:number|null;net:number;method:string;status:string;date:string};
export function parseTransfers(csv:string):CodTransfer[]|null {
  const [header,...rows]=csvRows(csv.replace(/^\uFEFF/,''));
  if(!header)return null;
  const names=header.map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,''));
  const ix=(...keys:string[])=>names.findIndex(x=>keys.includes(x));
  const crf=ix('crf','crfid','crfnumber'),net=ix('remittedamount','amountremitted','netremittedamount','netremittanceamount'),ref=ix('utr','utrid','utrnumber','utrno');
  if(crf<0 || net<0 || ref<0 || ix('trackingnumber','awb','awbnumber','awbno')>=0)return null;
  if(rows.length>15000)throw new ReportError('Use a CSV with up to 15,000 rows.');
  return rows.map((r,i)=>{
    const get=(n:number)=>(r[n]||'').trim();
    const id=get(crf),utr=get(ref).toUpperCase().replace(/\s/g,''),amount=paise(get(net));
    if(!id||id.length>100||amount===null)throw new ReportError('Invalid transfer on row '+(i+2)+'.');
    return {crf:id,utr:['-','NA','N/A','PENDING'].includes(utr)?'':utr,gross:paise(get(ix('codavailable','totalcodavailable'))),fees:paise(get(ix('deductions','totaldeductions','deduction'))),net:amount,
      method:get(ix('remittancemethod','paymentmethod','remittancemode')).slice(0,80),status:get(ix('status','remittancestatus')).slice(0,80),date:get(ix('date','remittancedate')).slice(0,64)};
  });
}

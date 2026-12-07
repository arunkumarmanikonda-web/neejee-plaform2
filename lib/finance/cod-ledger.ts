import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { parseCodReport, parseTransfers } from './cod-report';

export function codReportToken() {
  const key = process.env.SHIPROCKET_WEBHOOK_TOKEN?.trim();
  if (!key || key.length < 16) return null;
  return createHmac('sha256',key).update('neejee/finance/cod-report/v1').digest('hex');
}
export function authorizedReport(token: string) {
  const expected = codReportToken();
  return !!expected && /^[a-f0-9]{64}$/.test(token) && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}
export async function importCodReport(csv: string, source: 'admin'|'webhook') {
  const transfers = parseTransfers(csv);
  const rows = transfers ?? parseCodReport(csv);
  const digest = createHash('sha256').update(csv).digest('hex');
  const documents = rows.map(row => ({...row, fingerprint:createHash('sha256').update(JSON.stringify(row)).digest('hex')}));
  return prisma.$transaction(async tx => {
    const inserted = await tx.$executeRaw`INSERT INTO public.shiprocket_cod_report (digest, source, lines)
       VALUES (${digest}, ${source}, ${rows.length}) ON CONFLICT DO NOTHING`;
    if (!inserted) return {rows:rows.length, added:0, duplicate:true};
    if(transfers) {
      const added=await tx.$executeRaw`INSERT INTO public.shiprocket_cod_transfer (fingerprint,digest,crf,utr,gross,fees,net,method,status,reported_date)
        SELECT x.fingerprint,${digest},x.crf,x.utr,x.gross,x.fees,x.net,x.method,x.status,x.date
        FROM jsonb_to_recordset(${JSON.stringify(documents)}::jsonb) AS x(fingerprint text,crf text,utr text,gross bigint,fees bigint,net bigint,method text,status text,date text)
        ON CONFLICT DO NOTHING`;
      return {rows:rows.length,added,duplicate:false};
    }
    const added = await tx.$executeRaw`INSERT INTO public.shiprocket_cod_line (fingerprint, awb, order_ref, due, paid, utr, digest)
      SELECT x.fingerprint,x.awb,x."orderRef",x.due,x.paid,x.utr,${digest}
      FROM jsonb_to_recordset(${JSON.stringify(documents)}::jsonb) AS x(fingerprint text,awb text,"orderRef" text,due bigint,paid bigint,utr text)
      ON CONFLICT DO NOTHING`;
    return {rows:rows.length,added,duplicate:false};
  });
}

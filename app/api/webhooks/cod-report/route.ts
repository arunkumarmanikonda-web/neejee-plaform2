import { authorizedReport, importCodReport } from '@/lib/finance/cod-ledger';
import { allowedReportUrl, readReportBody, ReportError } from '@/lib/finance/cod-report';

export function GET() {
  return Response.json({service:'COD report receiver'},{headers:{'Cache-Control':'no-store'}});
}

export async function POST(req:Request) {
  const token=req.headers.get('x-api-key') || req.headers.get('x-webhook-token') || req.headers.get('x-auth-token') || req.headers.get('token') || (req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
  if(!authorizedReport(token)) return new Response(null,{status:401});
  try {
    let csv=await readReportBody(req.body);
    if(csv.trimStart().startsWith('{')) {
      let report;
      try { report=JSON.parse(csv); } catch { throw new ReportError('Invalid report notification.'); }
      const source=report?.data??report;
      const url=allowedReportUrl(typeof source === 'string' ? source : source?.download_url??source?.report_url??source?.report_link??source?.file_url??source?.url??source?.link);
      if(!url) throw new ReportError('A Shiprocket-hosted report download link is required.');
      const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!response.ok) return Response.json({error:'Report file is temporarily unavailable.'},{status:502});
      csv=await readReportBody(response.body);
    }
    return Response.json(await importCodReport(csv,'webhook'));
  } catch(e){ if(e instanceof ReportError) return Response.json({error:e.message},{status:422}); throw e; }
}

import { getSession } from '@/lib/auth';
import { requireFinancePerm } from '@/lib/finance/roles';
import { importCodReport } from '@/lib/finance/cod-ledger';
import { readReportBody, ReportError } from '@/lib/finance/cod-report';

export async function POST(req:Request) {
  const gate=requireFinancePerm(await getSession(),'finance.write');
  if(!gate.ok) return Response.json({error:gate.error},{status:gate.status});
  if(req.headers.get('origin')!==new URL(req.url).origin) return new Response(null,{status:403});
  try {return Response.json(await importCodReport(await readReportBody(req.body),'admin'));}
  catch(e){ if(e instanceof ReportError) return Response.json({error:e.message},{status:422}); throw e;}
}

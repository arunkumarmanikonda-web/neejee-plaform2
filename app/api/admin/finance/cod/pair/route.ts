import { getSession } from '@/lib/auth';
import { requireFinancePerm } from '@/lib/finance/roles';
import { codReportToken } from '@/lib/finance/cod-ledger';

export async function POST(req:Request) {
  const gate= requireFinancePerm(await getSession(),'finance.admin');
  if (!gate.ok) return Response.json({error:gate.error},{status:gate.status});
  if(req.headers.get('origin')!==new URL(req.url).origin) return new Response(null,{status:403});
  const token=codReportToken();
  if(!token) return Response.json({error:'Configure the tracking webhook token before pairing reports.'},{status:503});
  return Response.json({token},{headers:{'Cache-Control':'private, no-store'}});
}

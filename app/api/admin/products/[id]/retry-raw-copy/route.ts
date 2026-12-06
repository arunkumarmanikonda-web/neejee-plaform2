import {NextResponse} from 'next/server';
import {getSession,requireRole} from '@/lib/auth';
import {queueRawCopy,runRawCopy} from '@/lib/catalog/retry-raw-copy';

export const runtime='nodejs';
export const maxDuration=150;
export async function POST(_request:Request,{params}:{params:Promise<{id:string}>}) {
  const user=await getSession();
  if (!requireRole(user,['SUPER_ADMIN','ADMIN','CONTENT_EDITOR'])) return NextResponse.json({error:'Catalogue editor access required.'},{status:403});
  const {id}=await params;
  if (!await queueRawCopy(id)) return NextResponse.json({error:'Refresh the editor to view the latest draft.'},{status:409});
  await runRawCopy(id);
  return NextResponse.json({ok:true});
}

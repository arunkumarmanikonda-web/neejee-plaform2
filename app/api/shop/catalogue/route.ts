import { readHomeCatalogue } from '@/lib/home-catalogue';

export const dynamic = 'force-dynamic';
export async function GET(request:Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get('id');
  const createdAt = params.get('createdAt');
  if (!id || id.length>200 || !createdAt || createdAt.length!==24 || !Number.isFinite(Date.parse(createdAt))) {
    return Response.json({error:'Invalid catalogue page.'},{status:400});
  }
  const page = await readHomeCatalogue({id,createdAt});
  return Response.json(page);
}

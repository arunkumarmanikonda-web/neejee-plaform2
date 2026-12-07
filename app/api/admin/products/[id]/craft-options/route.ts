import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getSession, requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { changeCraftOption, CraftOptionError, readCraftEditor } from '@/lib/catalog/craft-options';

type Context = {params:Promise<{id:string}>};
async function allowed() {
  return requireRole(await getSession(), ['SUPER_ADMIN','ADMIN','CONTENT_EDITOR']);
}
function failure(error:unknown) {
  if (error instanceof CraftOptionError) return NextResponse.json({error:error.message},{status:error.status});
  console.error('[craft-options]',error instanceof Error ? error.name : 'Unexpected error');
  return NextResponse.json({error:'The options could not be loaded or saved. Please try again.'},{status:500});
}
export async function GET(request:Request, {params}:Context) {
  if (!await allowed()) return NextResponse.json({error:'Catalogue access required.'},{status:403});
  try {
    return NextResponse.json(await readCraftEditor((await params).id, new URL(request.url).searchParams.get('q') || ''),{headers:{'Cache-Control':'private, no-store'}});
  } catch (error) { return failure(error); }
}
export async function POST(request:Request, {params}:Context) {
  if (!await allowed()) return NextResponse.json({error:'Catalogue access required.'},{status:403});
  const body = await request.json().catch(() => null);
  if (!body || !['link','unlink'].includes(body.action) || typeof body.productId !== 'string' || !body.productId.trim()) {
    return NextResponse.json({error:'Choose a piece and an action.'},{status:400});
  }
  try {
    const {id} = await params;
    await prisma.$transaction(tx => changeCraftOption(tx,id,body.productId,body.action));
    revalidatePath('/');
    revalidatePath('/products');
    revalidatePath('/products/[slug]','page');
    revalidatePath('/categories/[slug]','page');
    revalidatePath('/edits/[slug]','page');
    revalidatePath('/api/products');
    return NextResponse.json({ok:true});
  } catch (error) { return failure(error); }
}

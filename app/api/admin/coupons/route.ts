// Admin coupons - list & create
import { couponChanges, CouponInputError } from '@/lib/coupon-admin';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession, requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const user = await getSession();
  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN', 'MARKETING_OPERATOR', 'MARKETING_MANAGER'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const coupons = await prisma.coupon.findMany({ orderBy: { validFrom: 'desc' }, take: 200 });
    return NextResponse.json({ coupons,canManage:requireRole(user,['ADMIN','SUPER_ADMIN']) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message, coupons: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const changes=couponChanges(body);
    const coupon=await prisma.coupon.create({data:{...changes,code:changes.code!,type:changes.type!,value:changes.value??0}});
    return NextResponse.json({ success: true, coupon });
  } catch (e: any) {
    if (e instanceof CouponInputError) return NextResponse.json({error:e.message},{status:400});
    const msg = e.code === 'P2002' ? 'Coupon code already exists' : e.message;
    return NextResponse.json({ error: msg }, { status: e.code==='P2002'?409:500 });
  }
}

export async function PATCH(request:Request) {
  const user=await getSession();
  if (!requireRole(user,['ADMIN','SUPER_ADMIN'])) return NextResponse.json({error:'Administrator access required.'},{status:403});
  const body=await request.json().catch(()=>null);
  if (!Array.isArray(body?.ids) || !body.ids.length || body.ids.length>200 || body.ids.some((id:unknown)=>typeof id!=='string'||!id) || typeof body.active!=='boolean')
    return NextResponse.json({error:'Choose coupons and an action.'},{status:400});
  const ids=[...new Set<string>(body.ids)];
  try {
    await prisma.$transaction(async tx=>{
      const result=await tx.coupon.updateMany({where:{id:{in:ids}},data:{active:body.active}});
      if (result.count!==ids.length) throw new CouponInputError('The coupon list changed. Refresh and try again.');
    });
    return NextResponse.json({updated:ids.length});
  } catch(error) {
    return NextResponse.json({error:error instanceof CouponInputError?error.message:'Could not update the selected coupons.'},{status:error instanceof CouponInputError?409:500});
  }
}

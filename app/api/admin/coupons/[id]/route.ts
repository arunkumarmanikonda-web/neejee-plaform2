// Admin single coupon - GET, PATCH, DELETE
import { couponChanges, CouponInputError } from '@/lib/coupon-admin';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession, requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSession();
  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const current=await prisma.coupon.findUnique({where:{id:params.id}});
    if (!current) return NextResponse.json({error:'Coupon not found.'},{status:404});
    const data=couponChanges(body,current);
    const result=await prisma.coupon.updateMany({
      where:{id:current.id,code:current.code,type:current.type,value:current.value,minCart:current.minCart,maxDiscount:current.maxDiscount,
        maxUses:current.maxUses,validFrom:current.validFrom,validTo:current.validTo,active:current.active},data,
    });
    if (!result.count) return NextResponse.json({error:'Coupon changed. Refresh and try again.'},{status:409});
    return NextResponse.json({success:true,coupon:await prisma.coupon.findUnique({where:{id:params.id}})});
  } catch (e: any) {
    if (e instanceof CouponInputError) return NextResponse.json({error:e.message},{status:400});
    if (e.code==='P2002') return NextResponse.json({error:'Coupon code already exists.'},{status:409});
    return NextResponse.json({error:'Could not save this coupon.'},{status:500});
  }
}

export async function DELETE(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSession();
  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    await prisma.coupon.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

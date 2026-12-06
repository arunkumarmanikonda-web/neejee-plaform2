import type { Coupon } from '@prisma/client';
import {parseCouponTime} from './coupon-schedule';

type Terms=Pick<Coupon,'code'|'type'|'value'|'minCart'|'maxDiscount'|'maxUses'|'validFrom'|'validTo'|'active'>;
export class CouponInputError extends Error {}

function integer(value:unknown,label:string) {
  if ((typeof value!=='number' && typeof value!=='string') || value==='' || !Number.isSafeInteger(Number(value)) || Number(value)<0 || Number(value)>2147483647)
    throw new CouponInputError('Enter a valid whole number for '+label+'.');
  return Number(value);
}

export function couponChanges(body:Record<string,unknown>, current?:Terms): Partial<Terms> {
  const data:Partial<Terms>={};
  if (!body || typeof body!=='object' || Array.isArray(body)) throw new CouponInputError('Enter valid coupon details.');
  if (body.code!==undefined) {
    if (typeof body.code!=='string'||!body.code.trim()) throw new CouponInputError('Enter a coupon code.');
    data.code=body.code.trim().toUpperCase();
  }
  if (body.type!==undefined) {
    if (body.type!=='PERCENT' && body.type!=='FLAT' && body.type!=='FREE_SHIPPING') throw new CouponInputError('Select a valid coupon type.');
    data.type=body.type;
  }
  if (!current && (!data.code || !data.type)) throw new CouponInputError('Code and type are required.');
  for (const key of ['minCart','value','maxDiscount','maxUses'] as const) {
    const value=body[key];
    if (value===undefined) continue;
    if (key==='maxDiscount'||key==='maxUses') data[key]=value===null ? null : integer(value,key)||null;
    else data[key]=integer(value,key);
  }
  if (body.active!==undefined) {
    if (typeof body.active!=='boolean') throw new CouponInputError('Choose whether to enable the coupon.');
    data.active=body.active;
  }
  try {
    if (body.validFrom!==undefined) data.validFrom=body.validFrom===null||body.validFrom==='' ? new Date() : parseCouponTime(body.validFrom);
    if (body.validTo!==undefined) data.validTo=body.validTo===null||body.validTo==='' ? null : parseCouponTime(body.validTo);
  } catch {throw new CouponInputError('Enter a valid coupon date and time.');}
  const terms={validFrom:new Date(),validTo:null,value:0,...current,...data};
  if ((!current||body.validFrom!==undefined||body.validTo!==undefined) && terms.validTo && terms.validTo<=terms.validFrom)
    throw new CouponInputError('The end must be later than the start.');
  if (!current||body.value!==undefined||body.type!==undefined) {
    if (terms.type!=='FREE_SHIPPING' && terms.value<=0) throw new CouponInputError('Enter a discount greater than zero.');
    if (terms.type==='PERCENT' && terms.value>100) throw new CouponInputError('The percentage cannot exceed 100.');
  }
  return data;
}

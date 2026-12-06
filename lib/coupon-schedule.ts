type Schedule = { active:boolean; validFrom:Date|string; validTo:Date|string|null; maxUses:number|null; usedCount:number };

export function couponStatus(c:Schedule, now=Date.now()) {
  if (!c.active) return 'Paused';
  if (new Date(c.validFrom).getTime()>now) return 'Scheduled';
  if (c.validTo && new Date(c.validTo).getTime()<now) return 'Expired';
  if (c.maxUses!==null && c.usedCount>=c.maxUses) return 'Exhausted';
  return 'Live';
}

const istOffset=330*60*1000;
export function couponLocalTime(instant:string|Date|null) {
  if (!instant) return '';
  return new Date(new Date(instant).getTime()+istOffset).toISOString().slice(0,16);
}
export function parseCouponTime(value:unknown) {
  if (typeof value!=='string') throw new Error('Enter a valid date and time.');
  const local=/^(\d{4}-\d\d-\d\dT\d\d:\d\d)(?::\d\d(?:\.\d{1,3})?)?$/.exec(value);
  if (!local && !/(Z|[+-]\d\d:\d\d)$/i.test(value)) throw new Error('Enter a valid date and time.');
  const date=new Date(local ? value+'+05:30' : value);
  if (!Number.isFinite(date.getTime()) || (local && couponLocalTime(date)!==local[1])) throw new Error('Enter a valid date and time.');
  return date;
}

const display = new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true});
export const displayCouponTime=(date:string|Date)=>display.format(new Date(date));

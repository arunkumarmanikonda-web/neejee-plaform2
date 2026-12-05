import { NextResponse } from 'next/server';
import { getSession, requireRole } from '@/lib/auth';
import { senderAddress, senderDomain, sendingState } from '@/lib/resend-sender';
import { resolveResendKey, sendResendEmail } from '@/lib/seller-onboarding/transactional-email';
import { fast2smsWebhook } from '@/lib/notifications/fast2sms-webhook';
import { checkPayoutAccess } from '@/lib/razorpayx';
import { PHOTO_STUDIO_MODEL } from '@/lib/ai-photo-studio/model';
import { falKey } from '@/lib/ai/fal-key';
import { checkShiprocketPickup } from '@/lib/shiprocket';
import { webhookSecretConfigured } from '@/lib/webhooks/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

async function read(service: string, url: string, authorization: string, evaluate: (data: any) => string | Promise<string>) {
  if (!authorization) return { service, state:'Missing credential' };
  try {
    const result = await fetch(url, { headers:{Authorization:authorization}, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(7000) });
    if (!result.ok) {
      const state = result.status === 401 ? 'Credential rejected' : result.status === 402 ? 'Billing required' :
        result.status === 403 ? 'Access restricted for this check' : 'Provider returned an error';
      return {service, state, http:result.status};
    }
    return {service, state:await evaluate(await result.json()), http:result.status};
  } catch { return {service, state:'Provider could not be reached'}; }
}

export async function GET() {
  if (!requireRole(await getSession(), ['SUPER_ADMIN','ADMIN'])) return NextResponse.json({error:'Unauthorized'}, {status:401});
  const fal = falKey(), email = resolveResendKey(), app = process.env.FACEBOOK_APP_ID?.trim(), secret = process.env.FACEBOOK_APP_SECRET?.trim();
  const sender = senderDomain(senderAddress());
  const active = {socialConnection:{status:'ACTIVE',OR:[{tokenExpiresAt:null},{tokenExpiresAt:{gt:new Date()}}]}};
  const providers = await Promise.all([
    checkShiprocketPickup(),
    {service:'Shiprocket tracking updates', state:webhookSecretConfigured(process.env.SHIPROCKET_WEBHOOK_TOKEN)
      ? 'Store token configured. Verify a tracking update from Shiprocket.'
      : 'Set the same tracking token in Shiprocket and Neejee to receive courier updates.'},
    {service:'AiSensy delivery and read reports', state:webhookSecretConfigured(process.env.AISENSY_WEBHOOK_SECRET)
      ? 'Store secret configured. Verify an incoming AiSensy delivery report.'
      : 'Delivery and read reports are available in AiSensy. Pair its callback with Neejee to update the store.'},
    fast2smsWebhook().then(result=>({service:'Fast2SMS',...result})),
    checkPayoutAccess().then(result=>({service:'RazorpayX',...result})),
    read('fal.ai','https://api.fal.ai/v1/models/pricing?endpoint_id='+encodeURIComponent(PHOTO_STUDIO_MODEL),fal ? 'Key '+fal : '', d =>
      d.prices?.some((p:{endpoint_id?:string})=>p.endpoint_id === PHOTO_STUDIO_MODEL)
        ? 'Photo Studio model pricing available · '+PHOTO_STUDIO_MODEL : 'Photo Studio model pricing unavailable'),
    read('Resend','https://api.resend.com/domains',email ? 'Bearer '+email : '',async d => {
      const domains = Array.isArray(d.data) ? d.data : [];
      const state = sendingState(domains,sender);
      const domain = domains.find((entry:{name?:string})=>entry.name?.toLowerCase() === sender);
      if (!domain?.id || domain.status === 'verified') return state;
      const detail = await read('Sender DNS','https://api.resend.com/domains/'+encodeURIComponent(domain.id),'Bearer '+email, data => {
        if (!Array.isArray(data.records)) return '';
        return data.records.filter((r:{record?:string;type?:string})=>r.record === 'SPF' && r.type === 'MX')
          .map((r:{name:string;value:string;priority:number;status:string})=>'MX '+r.name+' → '+r.value+' (priority '+r.priority+', '+r.status+')').join(' · ');
      });
      return detail.http === 200 && detail.state ? state+' · '+detail.state : state;
    }),
    read('Meta app','https://graph.facebook.com/v24.0/'+encodeURIComponent(app || '')+'?fields=id',app && secret ? 'Bearer '+app+'|'+secret : '',d=>d.id===app ? 'App credentials accepted' : 'App ID did not match'),
  ]);
  const [facebook,instagram]=await Promise.all([
    prisma.socialPageConnection.count({where:{...active,canPost:true}}),
    prisma.instagramBusinessConnection.count({where:active}),
  ]).catch(()=>[null,null]);
  return NextResponse.json({providers,facebook,instagram}, {headers:{'Cache-Control':'private, no-store'}});
}

export async function POST(request: Request) {
  const session=await getSession();
  if (!requireRole(session,['SUPER_ADMIN','ADMIN'])) return NextResponse.json({error:'Unauthorized'},{status:401});
  if (request.headers.get('origin') !== new URL(request.url).origin) return NextResponse.json({error:'Open this check from store settings.'},{status:403});
  if (new URL(request.url).searchParams.get('action') === 'verify-email-domain') {
    const key = resolveResendKey();
    const sender = senderDomain(senderAddress());
    if (!key || !sender) return NextResponse.json({error:'Configure the sender address and Resend key first.'},{status:400});
    const options = {headers:{Authorization:'Bearer '+key},redirect:'error' as const,cache:'no-store' as const};
    try {
      const list = await fetch('https://api.resend.com/domains',{...options,signal:AbortSignal.timeout(7000)});
      if (!list.ok) throw Error();
      const domain = (await list.json()).data.find((entry:{name?:string})=>entry.name?.toLowerCase() === sender);
      if (!domain?.id) return NextResponse.json({error:'The configured sender domain is absent from this Resend account.'},{status:404});
      const result = await fetch('https://api.resend.com/domains/'+encodeURIComponent(domain.id)+'/verify',
        {...options,method:'POST',signal:AbortSignal.timeout(7000)});
      if (!result.ok) throw Error();
      return NextResponse.json({message:'Resend is checking DNS for '+sender+'. Check provider connections for the result.'});
    } catch { return NextResponse.json({error:'Resend could not start verification of the configured sender domain.'},{status:502}); }
  }
  try {
    const sent=await sendResendEmail({to:'delivered@resend.dev',subject:'Neejee transactional delivery test',html:'<p>Neejee delivery verification.</p>'});
    return NextResponse.json({message:'Resend accepted the test from '+senderDomain(sent.from)+'.',id:sent.id},{headers:{'Cache-Control':'private, no-store'}});
  } catch { return NextResponse.json({error:'Resend did not confirm this test. Check the sending domain and the sending permission on the key.'},{status:502}); }
}

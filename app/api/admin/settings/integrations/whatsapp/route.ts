import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSession, requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { aisensyAdapter, aisensyCampaignUrl } from '@/lib/notifications/channels/aisensy';
import { orderWhatsAppEnabled } from '@/lib/notifications/order-whatsapp';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!requireRole(await getSession(), ['SUPER_ADMIN'])) return NextResponse.json({error:'Unauthorized'}, {status:403});
  if (req.headers.get('origin') !== new URL(req.url).origin) return NextResponse.json({error:'Open this test from store settings.'}, {status:403});
  if (!orderWhatsAppEnabled()) return NextResponse.json({error:'AiSensy order notifications are disabled or missing a campaign key.'}, {status:503});

  if (!aisensyCampaignUrl()) {
    return NextResponse.json({ error: 'AISENSY_API_URL must be an absolute HTTPS URL or empty to use the AiSensy default.' }, { status: 503 });
  }

  const body = await req.json().catch(()=>null);
  const digits = String(body?.phone || '').replace(/[\s()+-]/g,'');
  const recipient = /^[6-9]\d{9}$/.test(digits) ? '91'+digits : digits;
  if (!/^91[6-9]\d{9}$/.test(recipient)) return NextResponse.json({error:'Enter a valid Indian mobile number.'}, {status:400});

  const requestId = body?.requestId;
  if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return NextResponse.json({error:'Refresh Store Settings to start a new test.'}, {status:400});
  }
  const id = 'wa_test_' + createHash('sha256').update(recipient + ':' + requestId).digest('hex');
  const variables = {firstName:'Neejee tester', orderNumber:'TEST-NEEJEE', itemsSummary:'Test message only (no purchase)', totalRupees:'0', paymentMethod:'Test only'};

  // Serialize the claim for this recipient, including requests from another browser tab.
  // Release the transaction before contacting AiSensy. A crash leaves a visible pending claim.
  const blocked = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'wa-test:' + recipient}, 0))`;
    const history = await tx.notificationDispatch.findMany({
      where:{channel:'WHATSAPP', event:'ADMIN_WHATSAPP_TEST', recipient},
      select:{id:true, status:true, errorMessage:true, providerResponseJson:true, providerRequestId:true, sentAt:true},
      orderBy:[{createdAt:'desc'}, {id:'desc'}],
    });
    const replay = history.find(row => row.id === id);
    if (replay) return {message:'This test request was already recorded. Status: ' + replay.status + '.'};

    const unresolved = history.find(row => {
      if (row.status === 'read' || row.status === 'delivered' || row.status === 'sent') return false;
      if (row.status !== 'failed' || row.providerRequestId || row.sentAt) return true;
      const info = row.providerResponseJson;
      const rejected = info && typeof info === 'object' && !Array.isArray(info) && info.submission === 'rejected';
      // Older rows recorded only the error text. Only these definite pre-acceptance failures can be retried.
      const legacyRejection = info === null && (row.errorMessage === 'Unauthorized' || row.errorMessage === 'Failed to parse URL from ""');
      return !rejected && !legacyRejection;
    });
    if (unresolved) return {error:'An earlier test is pending or its outcome is unknown. Check the order_placed report before sending another test.'};
    const last = history[0];
    if (last?.status === 'sent' && body.confirmedDeliveryId !== last.id) {
      return {error:'AiSensy previously accepted a test for this number. Verify delivery in the campaign report before starting a separate test.', confirmId:last.id};
    }
    await tx.notificationDispatch.create({data:{
      id,channel:'WHATSAPP',event:'ADMIN_WHATSAPP_TEST',templateName:'order_placed',recipient,
      payloadJson:variables,status:'queued',attempt:1,maxAttempts:1,
    }});
    return null;
  });
  if (blocked) return NextResponse.json(blocked, {status:'error' in blocked ? 409 : 200});

  const result = await aisensyAdapter.send({id,channel:'WHATSAPP',event:'ORDER_PLACED',templateName:'order_placed',recipient,variables,status:'queued',attempt:1});
  if (!result.ok) {
    const rejected = result.submissionRejected === true;
    const reason = result.errorMessage || 'Submission unconfirmed';
    await prisma.notificationDispatch.update({where:{id},data:{
      status:'failed',errorMessage:reason,providerResponseJson:{submission:rejected ? 'rejected' : 'unknown'},
    }});
    const error = rejected
      ? (result.providerHttpStatus === 401 || result.providerHttpStatus === 403 || reason === 'Unauthorized'
        ? 'AiSensy rejected the campaign credentials. Check the production API Campaign Key, redeploy, then retry.'
        : 'AiSensy rejected this test. Check the campaign and notification log, then retry.')
      : 'AiSensy did not confirm submission. Check campaign history before sending another test.';
    return NextResponse.json({error},{status:502});
  }
  await prisma.notificationDispatch.update({where:{id},data:{status:'sent',providerRequestId:result.providerRequestId || null,sentAt:new Date()}});
  return NextResponse.json({message:'AiSensy accepted the test. Check the order_placed campaign report for delivery.'});
}

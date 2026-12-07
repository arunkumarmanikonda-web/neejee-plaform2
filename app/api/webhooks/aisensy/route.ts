import {incomingQuestion} from '@/lib/whatsapp/sakhi-message';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifySharedWebhookSecret, webhookSecretConfigured } from '@/lib/webhooks/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Project Webhooks sign the unmodified request bytes and wrap the message in data.message.
function projectReceipts(body: any) {
  const message = body?.data?.message;
  const campaignStatuses: Record<string, string> = {
    'contact.campaign.sent': 'sent',
    'contact.campaign.delivered': 'delivered',
    'contact.campaign.read': 'read',
  };
  if (!message || (body.topic !== 'message.status.updated' && !Object.hasOwn(campaignStatuses, body.topic))) return [];
  const status = campaignStatuses[body.topic] ?? String(message.status ?? '').toLowerCase();
  const ids = [message.messageId, message.id].filter((id): id is string => typeof id === 'string' && id.trim() !== '');
  return [...new Set(ids)].map(id => ({
    id, status, timestamp: message[status + '_at'] ?? body.created_at,
    deliveredAtMs: message.delivered_at, readAtMs: message.read_at,
    error: message.failureResponse,
  }));
}

function receiptDate(epochMs: unknown, fallback: Date) {
  if (typeof epochMs !== 'number' || epochMs <= 0) return fallback;
  const date = new Date(epochMs);
  return Number.isFinite(date.getTime()) ? date : fallback;
}

export async function POST(req: Request) {
  const secret = process.env.AISENSY_WEBHOOK_SECRET;
  if (!webhookSecretConfigured(secret)) {
    console.error('[webhooks.aisensy] AISENSY_WEBHOOK_SECRET not configured');
    return NextResponse.json({ error: 'Webhook unavailable' }, { status: 503 });
  }
  const signature = req.headers.get('x-aisensy-signature');
  const unauthorized = () => NextResponse.json({ error: 'Invalid webhook credentials' }, { status: 401 });
  if (signature === null && !verifySharedWebhookSecret(req, secret)) return unauthorized();
  if (signature !== null && !/^[0-9a-f]{64}$/i.test(signature)) return unauthorized();

  try {
    const bytes = Buffer.from(await req.arrayBuffer());
    if (signature !== null) {
      const expected = createHmac('sha256', secret!).update(bytes).digest();
      if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return unauthorized();
    }
    const body = JSON.parse(bytes.toString('utf8'));
    if (body?.topic === 'message.sender.user') {
      if (!signature) return unauthorized();
      const question = incomingQuestion(body);
      if (question && process.env.AISENSY_SAKHI_REPLIES === 'live') {
        const {queueSakhi,deliverSakhi}=await import('@/lib/whatsapp/sakhi-session');
        if (await queueSakhi(question)) after(()=>deliverSakhi(question.id));
      }
      return NextResponse.json({ok:true});
    }
    // Existing integrations can also send Meta batches or a single receipt.
    let receipts: any[];
    if (body?.topic !== undefined) {
      receipts = projectReceipts(body);
    } else if (Array.isArray(body?.entry)) {
      receipts = body.entry.flatMap((entry: any) => Array.isArray(entry?.changes)
        ? entry.changes.flatMap((change: any) => Array.isArray(change?.value?.statuses) ? change.value.statuses : [])
        : []);
    } else {
      receipts = [body];
    }
    for (const receipt of receipts) {
      const messageId = String(receipt?.messageId || receipt?.id || '').trim();
      const raw = String(receipt?.status || '').toLowerCase();
      const status = raw === 'undelivered' ? 'failed' : raw;
      if (!messageId || !['sent','delivered','read','failed'].includes(status)) continue;
      const error = receipt.error || receipt.errors?.[0];
      const previous = status === 'read' ? ['queued','sent','delivered'] : status === 'sent' ? ['queued'] : ['queued','sent'];
      const now = new Date();
      const readAt = receiptDate(receipt.readAtMs, now);
      const deliveredAt = receiptDate(receipt.deliveredAtMs, status === 'read' ? readAt : now);
      const where = { channel: 'WHATSAPP', providerRequestId: messageId, status: { in: previous } };
      const data = {
        status, providerResponseJson: { messageId, status, timestamp: receipt.timestamp || null, errorCode: error?.code || null },
        ...(status === 'failed' ? { errorMessage: error?.title || error?.message || error?.reason || 'WhatsApp delivery failed' } : {}),
        ...(status === 'delivered' ? { deliveredAt } : {}),
        ...(status === 'read' ? { readAt } : {}),
      };
      if (status === 'read') {
        await prisma.notificationDispatch.updateMany({ where: { ...where, deliveredAt: null }, data: { ...data, deliveredAt } });
      }
      await prisma.notificationDispatch.updateMany({where, data});
    }
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.warn('[webhooks.aisensy] receipt processing failed');
    return NextResponse.json({ error: 'Retry delivery receipt' }, { status: 503 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, configured: webhookSecretConfigured(process.env.AISENSY_WEBHOOK_SECRET) });
}

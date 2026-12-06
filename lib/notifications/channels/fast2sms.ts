import { fast2smsEntityId, fast2smsRoute } from '@/lib/fast2sms-config';
import { retryAfterMs } from '../retry-policy';
import type {
  ChannelAdapter,
  ChannelSendResult,
  DispatchRecord,
  NotificationEvent,
} from '../types';

function firstEnv(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = (process.env[key] || '').trim();
    if (value) return value;
  }
  return undefined;
}

function templateIdForEvent(event: NotificationEvent): string | undefined {
  switch (event) {
    case 'OTP_LOGIN':
    case 'OTP_SIGNUP':
      return firstEnv('FAST2SMS_TPL_OTP', 'FAST2SMS_OTP_TEMPLATE_ID');

    case 'ORDER_PLACED':
      return firstEnv('FAST2SMS_TPL_ORDER_PLACED', 'FAST2SMS_TPL_ORDER_COD_PLACED');

    case 'ORDER_CONFIRMED':
      return firstEnv('FAST2SMS_TPL_ORDER_CONFIRMED', 'FAST2SMS_TPL_PAYMENT_RECEIVED');

    case 'ORDER_PACKED':
      return firstEnv('FAST2SMS_TPL_ORDER_PACKED');

    case 'ORDER_SHIPPED':
      return firstEnv('FAST2SMS_TPL_ORDER_SHIPPED');

    case 'ORDER_OUT_FOR_DELIVERY':
      return firstEnv('FAST2SMS_TPL_OUT_FOR_DELIVERY', 'FAST2SMS_TPL_OFD');

    case 'ORDER_DELIVERED':
      return firstEnv('FAST2SMS_TPL_ORDER_DELIVERED', 'FAST2SMS_TPL_DELIVERED');

    case 'ORDER_CANCELLED':
      return firstEnv('FAST2SMS_TPL_ORDER_CANCELLED', 'FAST2SMS_TPL_CANCELLED');

    case 'ORDER_REFUNDED':
      return firstEnv('FAST2SMS_TPL_REFUND_PROCESSED', 'FAST2SMS_TPL_ORDER_REFUNDED');

    case 'CART_T1H':
    case 'CART_T24H':
    case 'CART_T72H':
    case 'CART_T7D':
    case 'CART_ABANDONED_T1H':
    case 'CART_ABANDONED_T24H':
    case 'CART_ABANDONED_T72H':
    case 'CART_ABANDONED_T7D':
      return firstEnv(
        'FAST2SMS_TPL_ABANDONED_CART',
        'FAST2SMS_TPL_T1H_NUDGE',
        'FAST2SMS_TPL_T24H_KARIGAR',
        'FAST2SMS_TPL_T72H_FAREWELL'
      );

    case 'TELECALLER_HANDOFF':
      return firstEnv('FAST2SMS_TPL_TELECALLER_HANDOFF', 'FAST2SMS_TPL_TELECALLER');

    case 'SELLER_ORDER_READY_TO_DISPATCH':
      return firstEnv('FAST2SMS_TPL_SELLER_ORDER_READY', 'FAST2SMS_TPL_SELLER_ORDER_DISPATCH');

    case 'SELLER_PAYOUT_PAID':
      return firstEnv('FAST2SMS_TPL_SELLER_PAYOUT', 'FAST2SMS_TPL_SELLER_PAYOUT_PROCESSED');

    case 'SELLER_INVENTORY_APPROVED':
      return firstEnv('FAST2SMS_TPL_PRODUCT_QC_APPROVED');

    case 'SELLER_INVENTORY_REJECTED':
      return firstEnv('FAST2SMS_TPL_PRODUCT_QC_REJECTED');

    default:
      return undefined;
  }
}

function varOrderForEvent(event: NotificationEvent): string[] {
  switch (event) {
    case 'OTP_LOGIN':
    case 'OTP_SIGNUP':
      return ['firstName', 'otpCode'];

    case 'ORDER_PLACED':
      return ['firstName', 'orderNumber'];

    case 'ORDER_CONFIRMED':
      return ['firstName', 'orderNumber'];

    case 'ORDER_PACKED':
      return ['firstName', 'orderNumber'];

    case 'ORDER_SHIPPED':
      return ['firstName', 'orderNumber'];

    case 'ORDER_OUT_FOR_DELIVERY':
      return ['firstName'];

    case 'ORDER_DELIVERED':
      return ['firstName'];

    case 'ORDER_CANCELLED':
      return ['firstName', 'orderNumber'];

    case 'ORDER_REFUNDED':
      return ['firstName', 'orderNumber'];

    case 'CART_T1H':
    case 'CART_T24H':
    case 'CART_T72H':
    case 'CART_T7D':
    case 'CART_ABANDONED_T1H':
    case 'CART_ABANDONED_T24H':
    case 'CART_ABANDONED_T72H':
    case 'CART_ABANDONED_T7D':
      return ['firstName', 'recoveryLink'];

    case 'TELECALLER_HANDOFF':
      return ['caseRef', 'adminLink'];

    case 'SELLER_ORDER_READY_TO_DISPATCH':
      return ['firstName', 'orderNumber'];

    case 'SELLER_PAYOUT_PAID':
      return ['firstName', 'payoutRef'];

    case 'SELLER_INVENTORY_APPROVED':
    case 'SELLER_INVENTORY_REJECTED':
      return ['firstName', 'submissionRef'];

    default:
      return [];
  }
}

const VAR_ALIASES: Record<string, string[]> = {
  otpCode: ['code','otp'],
  firstName: ['customerName', 'name', 'sellerName', 'vendorName', 'first_name'],
  orderNumber: ['orderRef', 'reference', 'order_id'],
  recoveryLink: ['recoverLink', 'cartLink', 'link', 'checkoutLink'],
  adminLink: ['reviewLink', 'link'],
  caseRef: ['cartId', 'reference'],
  payoutRef: ['reference', 'orderNumber'],
  submissionRef: ['reference', 'productSubmissionId', 'submissionId'],
};

function resolveVar(
  variables: Record<string, any> | null | undefined,
  key: string
): string | undefined {
  if (!variables) return undefined;

  const candidates = [key, ...(VAR_ALIASES[key] || [])];
  for (const candidate of candidates) {
    const value = variables[candidate];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value);
    }
  }

  if (key === 'firstName') return 'Customer';
  return undefined;
}

function normalizePhone(p: string): string {
  const digits = String(p || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 13 && digits.startsWith('091')) return digits.slice(3);
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export const fast2smsAdapter: ChannelAdapter = {
  name: 'fast2sms',
  channel: 'SMS',

  isConfigured() {
    return !!process.env.FAST2SMS_API_KEY && !!process.env.FAST2SMS_SENDER_ID;
  },

  async send(d: DispatchRecord): Promise<ChannelSendResult> {
    const apiKey = process.env.FAST2SMS_API_KEY?.trim();
    const senderId = process.env.FAST2SMS_SENDER_ID || 'NEEJEY';
    const baseUrl = process.env.FAST2SMS_BASE_URL || 'https://www.fast2sms.com/dev/bulkV2';

    if (!apiKey) {
      return {
        ok: false,
        errorMessage: 'FAST2SMS_API_KEY not set',
        permanentFailure: false,
      };
    }

    let messageId = templateIdForEvent(d.event);
    let variables = varOrderForEvent(d.event);
    let templateSender = senderId;
    // The linked receipt uses a registered fixed URL prefix and repeats the
    // order reference in its last slot. Activate only with its Fast2SMS ID.
    const linkedReceipt = d.templateName === 'checkout_receipt'
      && ['ORDER_PLACED', 'ORDER_CONFIRMED'].includes(d.event)
      && firstEnv('FAST2SMS_TPL_CHECKOUT_TRACKING');
    if (linkedReceipt) {
      messageId = linkedReceipt;
      variables = ['firstName', 'orderNumber', 'orderNumber'];
    }
    if (!messageId) {
      const {getTemplate,mapNotificationToSmsEvent} = await import('@/lib/sms-registry');
      const event = mapNotificationToSmsEvent(d.event) || (d.event.startsWith('CART_') ? 'abandoned_cart' : null);
      let template;
      try { template = event ? await getTemplate(event) : null; }
      catch { return {ok:false,permanentFailure:false,errorMessage:'SMS template registry unavailable'}; }
      if (template?.ready) {
        messageId = template.templateId;
        variables = template.varOrder;
        templateSender = template.providerSenderId || senderId;
      }
    }
    if (!messageId) {
      return {
        ok: false,
        errorMessage: `No Fast2SMS DLT template configured for event ${d.event}`,
        permanentFailure: true,
      };
    }

    const values: string[] = [];

    for (const key of variables) {
      const value = resolveVar(d.variables as Record<string, any>, key);
      if (value === undefined || value.includes('|')) {
        return {
          ok: false,
          errorMessage: `Missing required variable: ${key} for event ${d.event}`,
          permanentFailure: true,
        };
      }
      values.push(value);
    }

    const phone = normalizePhone(d.recipient);
    if (!phone || phone.length !== 10) {
      return {
        ok: false,
        errorMessage: `Invalid phone: ${d.recipient}`,
        permanentFailure: true,
      };
    }

    const params = new URLSearchParams({
      route: fast2smsRoute(),
      sender_id: templateSender,
      message: messageId,
      variables_values: values.join('|'),
      flash: '0',
      numbers: phone,
    });

    const entityId = fast2smsEntityId();
    if (entityId) {
      params.append('entity_id', entityId);
    }

    try {
      const res = await fetch(baseUrl, {
        method: 'POST',
        headers: { authorization: apiKey, 'Content-Type': 'application/x-www-form-urlencoded' },
        cache: 'no-store',
        redirect: 'error',
        body: params.toString(),
        signal: AbortSignal.timeout(15000),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || data?.return !== true || !data?.request_id) {
        return {
          ok: false,
          providerResponse: data,
          rateLimited: res.status === 429,
          retryAfterMs: retryAfterMs(res.headers.get('retry-after')),
          submissionRejected: data?.return===false,
          errorMessage: (Array.isArray(data?.message)?data.message.join(' '):String(data?.message||'No SMS acceptance reference')).slice(0,250),
          permanentFailure: res.status === 400 || res.status === 401,
        };
      }

      return {
        ok: true,
        providerRequestId: String(data.request_id),
        providerResponse: data,
      };
    } catch (e: any) {
      return {
        ok: false,
        errorMessage: e?.message || 'fetch failed',
        permanentFailure: false,
      };
    }
  },
};

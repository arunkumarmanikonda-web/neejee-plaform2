// Shiprocket integration — token caching, create order, generate AWB
// Activates when SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are set.
import { validAwb,validShipmentId,type Booking,type Waybill } from './shipping/shiprocket-dispatch';
const SR_BASE = 'https://apiv2.shiprocket.in/v1/external';

let cachedToken: { token: string; expiresAt: number } | null = null;

export function shiprocketConfigured() {
  return Boolean(process.env.SHIPROCKET_EMAIL?.trim() && process.env.SHIPROCKET_PASSWORD);
}

function pickupLocation() {
  return process.env.SHIPROCKET_PICKUP_LOCATION?.trim() || 'Primary';
}

async function getToken(): Promise<string | null> {
  if (!shiprocketConfigured()) return null;
  // Cache for 9 days (token valid 10)
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.token;

  try {
    const res = await fetch(`${SR_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(9000),
      body: JSON.stringify({
        email: process.env.SHIPROCKET_EMAIL?.trim(),
        password: process.env.SHIPROCKET_PASSWORD,
      }),
    });
    const data = await res.json();
    if (!res.ok || typeof data.token !== 'string' || !data.token.trim()) {
      console.warn('[shiprocket] authentication was rejected');
      return null;
    }
    cachedToken = { token: data.token, expiresAt: Date.now() + 9 * 24 * 60 * 60 * 1000 };
    return data.token;
  } catch (e: any) {
    console.warn('[shiprocket] auth exception', e.message);
    return null;
  }
}

/** Checks the same pickup alias used for booking, without creating a shipment. */
export async function checkShiprocketPickup(): Promise<{service: string; state: string}> {
  const service = 'Shiprocket';
  if (!shiprocketConfigured()) return { service, state: 'Enter the Shiprocket API user email and password under Shipping and messaging.' };
  const token = await getToken();
  if (!token) return { service, state: 'API login could not be confirmed. Check the Shiprocket API user credentials and try again.' };
  try {
    const result = await fetch(SR_BASE + '/settings/company/pickup?isActive=1', {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(7000),
    });
    if (result.status === 401) cachedToken = null;
    if (!result.ok) return { service, state: 'Pickup lookup failed (HTTP ' + result.status + '). Check API user access and try again.' };
    const addresses: unknown = (await result.json())?.data?.shipping_address;
    if (!Array.isArray(addresses)) return { service, state: 'Shiprocket did not return a usable pickup list. Try again before booking.' };
    const alias = pickupLocation();
    const found = addresses.some(address => address?.pickup_location === alias);
    return { service, state: found ? 'API login and active pickup location verified.' : 'Configured pickup name was not found among active locations. Copy its exact name from Shiprocket.' };
  } catch {
    return { service, state: 'Pickup lookup could not be completed. Try again before booking.' };
  }
}

export interface CreateShipmentArgs {
  orderNumber: string;
  orderDate: Date;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billing: {
    address: string;
    city: string;
    state: string;
    pincode: string;
  };
  items: Array<{ name: string; sku: string; quantity: number; pricePaise: number; hsnCode?: string }>;
  totalPaise: number;
  shippingPaise: number;
  giftWrapPaise: number;
  discountPaise: number;
  paymentMethod: 'COD' | 'Prepaid';
  weight?: number; // kg, default 0.5
  length?: number; // cm
  breadth?: number;
  height?: number;
}

export async function createShipment(args: CreateShipmentArgs):Promise<Booking> {
  const token = await getToken();
  if (!token) {
    return {ok:false,safeToRetry:true,error:'Carrier login failed before the booking was sent.'};
  }

  const payload = {
    order_id: args.orderNumber,
    order_date: args.orderDate.toISOString().slice(0, 10),
    pickup_location: pickupLocation(),
    billing_customer_name: args.customerName.split(' ')[0],
    billing_last_name: args.customerName.split(' ').slice(1).join(' ') || '.',
    billing_address: args.billing.address,
    billing_city: args.billing.city,
    billing_state: args.billing.state,
    billing_pincode: args.billing.pincode,
    billing_country: 'India',
    billing_email: args.customerEmail,
    billing_phone: args.customerPhone,
    shipping_is_billing: true,
    order_items: args.items.map((i) => ({
      name: i.name,
      sku: i.sku,
      units: i.quantity,
      selling_price: i.pricePaise / 100,
      hsn: i.hsnCode || '',
    })),
    payment_method: args.paymentMethod,
    sub_total: args.totalPaise / 100,
    shipping_charges: args.shippingPaise / 100,
    giftwrap_charges: args.giftWrapPaise / 100,
    total_discount: args.discountPaise / 100,
    length: args.length || 25,
    breadth: args.breadth || 20,
    height: args.height || 10,
    weight: args.weight || 0.5,
  };

  try {
    const res = await fetch(`${SR_BASE}/orders/create/adhoc`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      signal:AbortSignal.timeout(14000),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && validShipmentId(data?.shipment_id)) {
      return {ok:true,shipmentId:String(data.shipment_id),carrierOrderId:validShipmentId(data.order_id)?String(data.order_id):null};
    }
    if ([401,403,429].includes(res.status)) {
      if (res.status===401) cachedToken=null;
      return {ok:false,safeToRetry:true,error:'The carrier rejected the booking before submission. Check access or retry later.'};
    }
    return {ok:false,safeToRetry:false,error:'Booking needs reconciliation. Search Shiprocket for the Neejee order number before trying again.'};
  } catch {
    return {ok:false,safeToRetry:false,error:'The carrier did not confirm the booking. Check Shiprocket for the order number.'};
  }
}

export async function generateAwb(shipmentId:string):Promise<Waybill> {
  const token=await getToken();
  if (!token) return {ok:false,safeToRetry:true,error:'Shipment saved. Carrier login failed before the waybill request.'};
  try {
    const res=await fetch(SR_BASE+'/courier/assign/awb',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(14000),body:JSON.stringify({shipment_id:shipmentId}),
    });
    const data=await res.json().catch(()=>null);
    const details=data?.response?.data;
    if (res.ok && (data?.awb_assign_status===1 || data?.awb_assign_status==='1' || data?.awb_assign_status===true) && validAwb(details?.awb_code)) {
      return {ok:true,awb:String(details.awb_code),courier:typeof details.courier_name==='string'?details.courier_name:null};
    }
    if ([401,403,429].includes(res.status)) {
      if (res.status===401) cachedToken=null;
      return {ok:false,safeToRetry:true,error:'Shipment saved. The carrier rejected the waybill request. Retry this shipment later.'};
    }
    const reason=data?.message || data?.response?.data?.awb_assign_error || data?.response?.message;
    if((data?.awb_assign_status===0 || data?.awb_assign_status==='0') && typeof reason==='string' && reason.trim()) {
      return {ok:false,safeToRetry:true,error:'Shiprocket could not assign a waybill. '+reason.trim().slice(0,200)};
    }
    return {ok:false,safeToRetry:false,error:'Waybill assignment is unconfirmed. Use Check Shiprocket status before retrying.'};
  } catch {
    return {ok:false,safeToRetry:false,error:'Shipment saved. Check whether Shiprocket assigned an AWB before retrying.'};
  }
}

const carrierText=(value:unknown)=> typeof value==='string' || typeof value==='number' ? String(value).trim().slice(0,150) : '';
const pickupDate=(value:unknown)=>{const date=carrierText(value);return /^20\d{2}[-/]\d\d[-/]\d\d/.test(date)?date:null;};

export function readShipmentDetails(payload:any,shipmentId:string,carrierOrderId:string|null) {
  const shipment=payload?.data ?? payload;
  if (!shipment || String(shipment.id ?? shipment.shipment_id)!==shipmentId ||
      (carrierOrderId && shipment.order_id && String(shipment.order_id)!==carrierOrderId)) throw Error('Shiprocket returned a different shipment reference.');
  const statuses:Record<string,string>={'1':'AWB ASSIGNED','2':'LABEL GENERATED','3':'PICKUP SCHEDULED','4':'PICKUP QUEUED','6':'SHIPPED','7':'DELIVERED','8':'CANCELLED','11':'PENDING','13':'PICKUP ERROR','15':'PICKUP RESCHEDULED','17':'OUT FOR DELIVERY','18':'IN TRANSIT','19':'OUT FOR PICKUP','20':'PICKUP EXCEPTION','42':'PICKED UP'};
  const raw=carrierText(shipment.status_text || shipment.shipment_status || shipment.status || shipment.shipment_status_id).toUpperCase().replace(/_/g,' ');
  const state=statuses[raw] || raw;
  const awb=validAwb(shipment.awb || shipment.awb_code)?String(shipment.awb || shipment.awb_code):null;
  const date=pickupDate(shipment.pickup_scheduled_date || shipment.pickup_scheduled_on);
  const reference=carrierText(shipment.pickup_token_number)||null;
  const pickupState=/CANCEL|PICKUP ERROR|PICKUP FAILED|PICKUP EXCEPTION/.test(state)?'ISSUE'
    : /PICKED UP|IN TRANSIT|^SHIPPED$|^DELIVERED$|OUT FOR DELIVERY/.test(state)?'COLLECTED'
    : /PICKUP (RE)?SCHEDULED|OUT FOR PICKUP/.test(state)||date?'SCHEDULED'
    : /PICKUP (QUEUE|REQUEST)/.test(state)||reference?'REQUESTED'
    : awb || /^(NEW|INVOICED|AWB ASSIGNED|READY TO SHIP|PENDING)$/.test(state)?'NOT_CONFIRMED':'UNKNOWN';
  return {carrierStatus:state || 'Status unavailable',awb,courier:carrierText(shipment.courier_name)||null,pickupState,pickupDate:date,pickupReference:reference};
}

export async function lookupShipment(shipmentId:string,carrierOrderId:string|null) {
  const token=await getToken();
  if(!token || !validShipmentId(shipmentId)) throw Error('Shiprocket lookup unavailable.');
  const options={headers:{Authorization:'Bearer '+token},cache:'no-store' as const,redirect:'error' as const};
  const res=await fetch(SR_BASE+'/shipments/'+shipmentId,{...options,signal:AbortSignal.timeout(10000)});
  if(res.status===401) cachedToken=null;
  if(res.ok) {
    const payload=await res.json();
    try { return readShipmentDetails(payload,shipmentId,carrierOrderId); }
    catch { if(!carrierOrderId) throw Error('Shiprocket did not return the saved shipment.'); }
  } else if(![403,404].includes(res.status)) throw Error('Shiprocket lookup returned HTTP '+res.status+'.');
  if(!validShipmentId(carrierOrderId)) throw Error('Shiprocket lookup returned no matching shipment.');
  const alternate=await fetch(SR_BASE+'/orders/show/'+carrierOrderId,{...options,signal:AbortSignal.timeout(8000)});
  if(!alternate.ok) throw Error('Shiprocket order lookup returned HTTP '+alternate.status+'.');
  const data=(await alternate.json())?.data;
  if(String(data?.id)!==carrierOrderId) throw Error('Shiprocket returned a different order reference.');
  const shipments=Array.isArray(data.shipments)?data.shipments:[data.shipments];
  const shipment=shipments.find((entry:any)=>String(entry?.id ?? entry?.shipment_id)===shipmentId);
  if(!shipment) throw Error('The carrier order does not contain the recorded shipment.');
  return readShipmentDetails({data:{...shipment,status_text:shipment.status_text || (typeof data.status==='string' && !/^\d+$/.test(data.status) && !shipment.status ? data.status : null)}},shipmentId,carrierOrderId);
}

export async function requestCarrierPickup(shipmentId:string) {
  const token=await getToken();
  if(!token) throw Error('Shiprocket login failed before pickup could be requested.');
  const res=await fetch(SR_BASE+'/courier/generate/pickup',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({shipment_id:[Number(shipmentId)]}),signal:AbortSignal.timeout(12000),redirect:'error'});
  const data=await res.json().catch(()=>null);
  if(!res.ok || Number(data?.pickup_status)!==1) throw Error('Shiprocket did not confirm the pickup request. Refresh carrier status before retrying.');
  const details=data.response?.data || data.response || {};
  const date=pickupDate(details.pickup_scheduled_date || details.pickup_scheduled_on);
  return {pickupState:date?'SCHEDULED':'REQUESTED',pickupDate:date,pickupReference:carrierText(details.pickup_token_number)||null};
}

/** Generate the printable shipping label for a previously assigned waybill. */
export async function shippingLabelUrl(shipmentId:string) {
  if(!validShipmentId(shipmentId)) throw Error('Invalid shipment ID.');
  const token=await getToken();
  if(!token) throw Error('Shiprocket API login failed.');
  const response=await fetch(SR_BASE+'/courier/generate/label',{method:'POST',cache:'no-store',redirect:'error',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({shipment_id:[Number(shipmentId)]}),signal:AbortSignal.timeout(15000)});
  const data=await response.json().catch(()=>null);
  if(!response.ok || !data?.label_url) throw Error('Shiprocket has not issued a label for this waybill.');
  const url=new URL(data.label_url);
  const host=url.hostname;
  const carrierHost=host==='shiprocket.in'||host.endsWith('.shiprocket.in')||/^kr-multichannel\.s3([.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host)
    || (/^s3([.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host)&&url.pathname.startsWith('/kr-multichannel/'));
  if(url.protocol!=='https:'||url.username||url.password||url.port||!carrierHost) throw Error('The carrier returned an unrecognised label link.');
  return url.href;
}

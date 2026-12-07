'use client';
import { useState } from 'react';
import { dispatchPayment,reviewable } from '@/lib/shipping/shiprocket-dispatch';

const pickupLabels:Record<string,string>={SCHEDULED:'Pickup scheduled',REQUESTED:'Pickup requested, awaiting a date',REQUESTING:'Pickup request in progress',CHECK_PICKUP:'Pickup request unconfirmed',COLLECTED:'Collected by the courier',ISSUE:'Pickup issue',NOT_CONFIRMED:'Pickup not scheduled',UNKNOWN:'Pickup status unavailable'};
type InputOrder={pickupState:string|null;pickupDate:string|null;pickupReference:string|null;carrierStatus:string|null;carrierCheckedAt:string|null;orderNumber:string;status:string;paymentMethod:string|null;paymentStatus:string;awbNumber:string|null;
  shiprocketPaymentMode:string|null;shiprocketShipmentId:string|null;shiprocketStage:string|null;shiprocketClaimedAt:string|null};
export function OrderDispatch({order,onChange,carrierConnected}:{order:InputOrder;carrierConnected:boolean;onChange:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [choice,setChoice]=useState('found');
  const [id,setId]=useState(order.shiprocketShipmentId||'');
  const [awb,setAwb]=useState('');
  const [checked,setChecked]=useState(false);
  const [carrierMode,setCarrierMode]=useState('');
  const expectedMode=dispatchPayment(order);
  const mismatch=!!order.shiprocketShipmentId && !order.shiprocketStage && !!expectedMode && order.shiprocketPaymentMode!==expectedMode;
  const paymentReview=mismatch || order.shiprocketStage==='CHECK_PAYMENT';
  const review=mismatch || reviewable({shiprocketStage:order.shiprocketStage,shiprocketClaimedAt:order.shiprocketClaimedAt?new Date(order.shiprocketClaimedAt):null});
  async function submit(reconcile=false) {
    setBusy(true);setMessage('');
    try {
      const res=await fetch('/api/admin/orders/'+encodeURIComponent(order.orderNumber)+'/shiprocket',{
        method:reconcile?'PATCH':'POST',headers:{'Content-Type':'application/json'},
        ...(reconcile?{body:JSON.stringify({action:choice,shipmentId:choice==='found'?(order.shiprocketShipmentId||id):'',awb:choice==='found'?awb:'',verified:checked,carrierPaymentMode:carrierMode})}:{}),
      });
      const result=await res.json().catch(()=>({}));
      setMessage(result.error||result.message||(res.ok?'Dispatch updated.':'Check carrier status.'));
      if (res.ok || res.status===409 || res.status===503) await onChange();
    } catch {setMessage('Could not reach the console. Refresh the order before trying again.');}
    finally{setBusy(false);}
  }
  async function carrier(action:'refresh'|'request') {
    setBusy(true);setMessage('');
    try {
      const res=await fetch('/api/admin/orders/'+encodeURIComponent(order.orderNumber)+'/pickup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});
      const data=await res.json();
      setMessage(data.error||data.message);
      await onChange();
    } catch {setMessage('Could not reach Shiprocket. Refresh carrier status.');}
    finally {setBusy(false);}
  }
  return <div className="mt-4 space-y-2 border-t border-mitti/20 pt-3 font-ui text-sm">
    {order.shiprocketShipmentId && <p>Shiprocket shipment {order.shiprocketShipmentId}</p>}
    {order.shiprocketShipmentId && <section className="space-y-2" aria-label="Carrier pickup">
      <strong>{pickupLabels[order.pickupState||''] || 'Pickup has not been confirmed'}</strong>
      {order.carrierStatus && <p>Shiprocket status · {order.carrierStatus}</p>}
      {order.carrierCheckedAt && <p>Last checked · {new Date(order.carrierCheckedAt).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'})} IST</p>}
      {order.pickupDate && <p>Pickup date · {order.pickupDate}</p>}
      {order.awbNumber && <form method="post" target="_blank" rel="noopener noreferrer" action={'/api/admin/orders/'+encodeURIComponent(order.orderNumber)+'/shipping-label'}><button className="btn-outline">Open shipping label</button></form>}
      {order.pickupReference && <p>Pickup reference · {order.pickupReference}</p>}
      {!order.awbNumber && <p>No courier waybill has been assigned. Assign a waybill before requesting pickup.</p>}
      <button type="button" className="btn-outline" disabled={busy} onClick={()=>void carrier('refresh')}>Check Shiprocket status</button>
      {order.awbNumber && expectedMode && order.pickupState==='NOT_CONFIRMED' && <button type="button" className="btn-primary" disabled={busy} onClick={()=>void carrier('request')}>Request pickup</button>}
    </section>}
    {review ? <details><summary className="font-semibold">Reconcile with Shiprocket</summary>
      <p className="mt-2">Search for {order.orderNumber} in the carrier dashboard and check its shipment, AWB and payment method.</p>
      <label className="block mt-2">Dashboard result<select value={choice} onChange={e=>{setChoice(e.target.value);setChecked(false);}} className="w-full p-2 bg-ivory border">
        <option value="found">Matching shipment found</option><option value="absent" disabled={paymentReview}>{order.shiprocketShipmentId?'No AWB assigned to this shipment':'No matching shipment exists'}</option></select></label>
      {choice==='found' && <><label className="block mt-2">Shiprocket shipment ID<input value={order.shiprocketShipmentId||id} readOnly={!!order.shiprocketShipmentId} onChange={e=>{setId(e.target.value);setChecked(false);}} className="w-full p-2 bg-ivory border" inputMode="numeric"/></label>
        <label className="block mt-2">AWB if assigned<input value={awb} onChange={e=>{setAwb(e.target.value);setChecked(false);}} className="w-full p-2 bg-ivory border"/></label></>}
      {choice==='found' && expectedMode && <label className="block mt-2">Payment method shown in Shiprocket (order requires {expectedMode})<select value={carrierMode} onChange={e=>{setCarrierMode(e.target.value);setChecked(false);}} className="w-full p-2 bg-ivory border"><option value="">Select carrier payment method</option><option value="COD">COD</option><option value="Prepaid">Prepaid</option></select></label>}
      <label className="flex gap-2 mt-2"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>I checked this order and the latest shipment status in Shiprocket.</label>
      <button type="button" className="btn-primary mt-2" disabled={busy||!checked||(paymentReview&&choice==='absent')||(choice==='found'&&!!expectedMode&&carrierMode!==expectedMode)||(choice==='found'&&!(order.shiprocketShipmentId||id).trim())} onClick={()=>void submit(true)}>Save reconciliation</button>
    </details> : order.awbNumber ? <p>AWB {order.awbNumber}</p> : order.shiprocketStage ? <button className="btn-outline" type="button" onClick={()=>void onChange()}>Refresh dispatch status</button> :
    !carrierConnected ? <p>Enter the courier and waybill above to record a manual dispatch. Connect Shiprocket in Settings to book a shipment here.</p> :
    <button type="button" onClick={()=>void submit()} disabled={!dispatchPayment(order)||busy} className="btn-outline w-full disabled:opacity-50">{busy?'Contacting Shiprocket…':order.shiprocketShipmentId?'Assign AWB to saved shipment':'Book with Shiprocket'}</button>}
    {/wallet|minimum required balance/i.test(message || '') && <p><a className="underline" href="https://app.shiprocket.in/" target="_blank" rel="noopener noreferrer">Open Shiprocket to recharge</a>. Once the balance is credited, assign the waybill to this saved shipment.</p>}
    {message && <p role="status">{message}</p>}
  </div>;
}

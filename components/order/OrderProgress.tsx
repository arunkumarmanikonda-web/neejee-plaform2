import type { ShipmentProgress } from '@/lib/shipping/customer-progress';

export function OrderProgress({ progress }: { progress: ShipmentProgress }) {
  return <section aria-label="Order status" className="my-6 bg-beige p-6">
    <p className="label text-madder">Order status</p>
    <h2 className="font-display text-2xl mt-2">{progress.status}</h2>
    {progress.detail && <p className="mt-2">{progress.detail}</p>}
    {progress.courier && <p className="mt-2">Courier · {progress.courier}</p>}
    {progress.awb && <p>Waybill · {progress.awb}</p>}
    {progress.url && <a className="btn-primary inline-block mt-4" href={progress.url} target="_blank" rel="noopener noreferrer">Track shipment</a>}
  </section>;
}

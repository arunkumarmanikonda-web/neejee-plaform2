'use client';
import type { ReactNode } from 'react';
import { pieceFields, type PieceFacts } from '@/lib/catalog/piece-notes';

export function PieceNotesEditor({ facts, onChange, action }: {action?:ReactNode; facts:PieceFacts; onChange:(value:PieceFacts)=>void}) {
  return <section className="my-5 border border-mitti/30 p-4"><h3 className="font-display text-xl">The piece, up close</h3>
    {action}
    <p className="text-sm my-3">Review details from the product brief. Save the product to apply your edits.</p>
    <div className="grid sm:grid-cols-2 gap-3">{(Object.keys(pieceFields) as (keyof PieceFacts)[]).map(key=><label key={key} className="text-sm">{pieceFields[key]}<input value={facts[key]||''} maxLength={400} className="block border p-2 w-full mt-1" onChange={e=>onChange({...facts,[key]:e.target.value})}/></label>)}</div>
  </section>;
}

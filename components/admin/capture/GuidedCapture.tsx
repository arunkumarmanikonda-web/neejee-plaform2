'use client';
import { useState } from 'react';
import { useClientReady } from '@/lib/use-client-ready';
import { Camera } from 'lucide-react';
import CaptureDialog from './CaptureDialog';
import { capturedShot, guideFor, guideNames, matchesShot, shotFileName, shotsFor, type CaptureView, type Guide } from '@/lib/product-capture/frames';
import css from './capture.module.css';

type Props = {
  category: string; images: string[]; onUse: (file: File, previous?: string) => Promise<void>;
  max?: number; disabled?: boolean; appendOnly?: boolean;
};
export default function GuidedCapture({ category, images, max = Infinity, disabled, appendOnly, onUse }: Props) {
  const ready = useClientReady();
  const known=new Set(images.map(url=>capturedShot(url)?.guide).filter((g):g is Guide=>!!g));
  const inferred = known.size===1 ? [...known][0] : guideFor(category);
  const [override, setOverride] = useState<{base:Guide; guide:Guide} | null>(null);
  const guide = override?.base === inferred ? override.guide : inferred;
  const [open, setOpen] = useState<CaptureView | null>(null);
  const [message, setMessage] = useState('');
  const fileFor = (shot: CaptureView) => shotFileName(guide, shot);
  const existing = (shot: CaptureView) => images.find(url => matchesShot(url, fileFor(shot)));
  return <section className={css.panel} aria-label="Guided product photography">
    <div className={css.top}><h3>Photograph this piece</h3>
      <label className={css.select}>Shot guide <select value={guide} disabled={!ready || disabled} onChange={e => { setOverride({base:inferred,guide:e.target.value as Guide}); setMessage(''); }}>
        {(Object.keys(guideNames) as Guide[]).map(key => <option key={key} value={key}>{guideNames[key]}</option>)}
      </select></label>
    </div>
    <div className={css.grid}>{shotsFor(guide).map(shot => {
      const image = existing(shot);
      return <button key={shot.id} type="button" className={css.slot}
        disabled={!ready || disabled || (image ? !!appendOnly : images.length >= max)}
        onClick={() => { setMessage(''); setOpen(shot); }}>
        {image ? <img src={image} alt="" /> : <Camera size={18} aria-hidden="true" />}
        <span>{shot.label}<small>{image ? (appendOnly ? 'Captured' : 'Retake') : (shot.optional ? 'Optional photo' : 'Take photo')}</small></span>
      </button>;
    })}</div>
    <p aria-live="polite" className="text-xs mt-2">{message || (images.length >= max ? 'Gallery is full. Remove an image to add another view.' : '')}</p>
    {open && <CaptureDialog key={fileFor(open)} shot={open} category={guideNames[guide]} fileName={fileFor(open)}
      onClose={() => setOpen(null)} onUse={async file => {
        await onUse(file, existing(open));
        setMessage(open.label + ' added.');
      }} />}
  </section>;
}

export { uploadCataloguePhoto as uploadShot } from '@/lib/admin/upload-catalogue-photo';

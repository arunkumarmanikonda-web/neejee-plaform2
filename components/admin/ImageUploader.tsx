'use client';
import { useRef, useState } from 'react';
import GuidedCapture, { uploadShot } from './capture/GuidedCapture';
import { Upload, X, MoveUp, MoveDown, Loader2 } from 'lucide-react';

interface Props {
  captureCategory?: string;
  compactCapture?: boolean;
  detailOnly?: boolean;
  images: string[];
  onChange: (images: string[]) => void;
  folder?: string;
  max?: number;
  label?: string;
  endpoint?: string;
  onBusyChange?: (busy: boolean) => void;
}

export function ImageUploader({ captureCategory, compactCapture, detailOnly, images, onChange, onBusyChange, folder = 'products', max = 10, label = 'PRODUCT IMAGES', endpoint = '/api/admin/upload' }: Props) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(images);
  latest.current = images;
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  function setBusy(value: boolean) {
    busy.current = value;
    setUploading(value);
    onBusyChange?.(value);
  }

  async function saveCapture(file: File, previous?: string) {
    if (!previous && latest.current.length >= max) throw new Error('The image gallery is full.');
    if (busy.current) throw new Error('Another upload is in progress.');
    setBusy(true);
    try {
      const url = await uploadShot(file, folder, endpoint);
      const current = latest.current;
      if (previous && current.includes(previous)) onChange(current.map(image => image === previous ? url : image));
      else if (current.length < max) onChange([...current, url]);
      else throw new Error('The gallery filled up. Remove an image and try again.');
    } finally { setBusy(false); }
  }

  const upload = async (files: FileList | File[]) => {
    if (busy.current || !files || files.length === 0) return;
    setError(''); setBusy(true);
    try {
      const selected = Array.from(files);
      if (selected.length > max-latest.current.length) throw new Error('There is room for '+(max-latest.current.length)+' more photos in this gallery.');
      for (let index=0; index<selected.length; index++) {
        const file = selected[index];
        try {
          const url = await uploadShot(file,folder,endpoint);
          latest.current = [...latest.current,url];
          onChange(latest.current);
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Upload failed.';
          throw new Error(file.name+' · '+message+' '+index+' of '+selected.length+' selected photos were saved.');
        }
      }
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const remove = (i: number) => {
    const next = images.filter((_, idx) => idx !== i);
    onChange(next);
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= images.length) return;
    const next = [...images];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (e.dataTransfer.files?.length) upload(e.dataTransfer.files);
  };

  const capture = captureCategory !== undefined && <GuidedCapture category={captureCategory} images={images} max={max} disabled={uploading} onUse={saveCapture} />;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="label text-mitti">{label}</p>
        <p className="font-ui text-xs text-mitti">{images.length}/{max}</p>
      </div>


      {/* Image grid */}
      {images.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {images.map((url, i) => (
            <div key={url + i} className="relative group bg-ivory border border-mitti/20 aspect-square overflow-hidden">
              <img src={url} alt={`Image ${i + 1}`} className="w-full h-full object-cover" />
              {i === 0 && !detailOnly && (
                <span className="absolute top-1 left-1 bg-madder text-ivory text-[10px] px-2 py-0.5 tracking-widest font-ui">
                  PRIMARY
                </span>
              )}
              <div className="absolute inset-0 bg-kohl/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0}
                  className="p-1.5 bg-ivory text-kohl rounded disabled:opacity-30" title="Move up">
                  <MoveUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === images.length - 1}
                  className="p-1.5 bg-ivory text-kohl rounded disabled:opacity-30" title="Move down">
                  <MoveDown className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => remove(i)}
                  className="p-1.5 bg-madder text-ivory rounded" title="Remove">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Drop zone */}
      {images.length < max && (
        <div
          onDragOver={e => { e.preventDefault(); e.stopPropagation(); }}
          onDrop={onDrop}
          role="button" tabIndex={uploading ? -1 : 0} aria-disabled={uploading}
          aria-label={detailOnly ? "Upload additional feature photos" : "Upload product photos"}
          onKeyDown={e=>{ if (!uploading && (e.key==='Enter' || e.key===' ')) { e.preventDefault(); fileRef.current?.click(); } }}
          onClick={() => { if (!uploading) fileRef.current?.click(); }}
          className="border-2 border-dashed border-mitti/30 hover:border-madder transition-colors cursor-pointer p-8 text-center bg-beige/50">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={e => e.target.files && upload(e.target.files)}
          />
          {uploading ? (
            <div className="flex items-center justify-center gap-2 text-mitti">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="font-ui text-sm">Uploading...</span>
            </div>
          ) : (
            <>
              <Upload className="w-6 h-6 text-mitti mx-auto" />
              <p className="font-ui text-sm text-kohl mt-2">Drop images here or click to upload</p>
              <p className="font-ui text-xs text-mitti mt-1">JPG, PNG, WEBP up to 15 MB each{detailOnly ? '' : ' · first image is the primary'}</p>
            </>
          )}
        </div>
      )}

      {compactCapture ? <details><summary className="cursor-pointer font-ui text-sm text-mitti">Photograph this piece with the shot guide</summary>{capture}</details> : capture}

      {error && <p className="font-ui text-xs text-madder">{error}</p>}
    </div>
  );
}

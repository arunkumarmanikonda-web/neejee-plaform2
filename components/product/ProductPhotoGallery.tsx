'use client';
import Image from 'next/image';
import { useState } from 'react';
import { usePhotoRail } from '@/components/gallery/usePhotoRail';
import { PhotoControls } from '@/components/gallery/PhotoControls';
import { DetailViewer } from './DetailViewer';
import { usePhotoPlayback } from '@/components/gallery/usePhotoPlayback';
import './tile-gallery.css';

export function ProductPhotoGallery({product, galleryImages, onSale, discount}: {
  product:{name:string; galleryLabels?:Record<string,string>; arTryOnEligible?:boolean; aiTryOnEligible?:boolean; video?:string};
  galleryImages:string[]; onSale:boolean; discount:number;
}) {
  const rail=usePhotoRail(galleryImages.length);
  const {active:activeImage,go:setActiveImage}=rail;
  const [inspecting,setInspecting]=useState(false);
  const playback=usePhotoPlayback(galleryImages.length,activeImage,setActiveImage,{intervalMs:9000,resumeAfterScroll:true,suspended:inspecting});
  return (
    <div {...playback.regionProps} role="group" aria-label={product.name+' photographs'} aria-roledescription="carousel">
          <div className={(galleryImages.length === 1 ? "aspect-[3/2]" : "aspect-[4/5]")+" bg-beige relative overflow-hidden"}>
            {galleryImages.length ? <div className="photo-rail h-full" {...rail.props} onKeyDown={rail.onKeyDown} tabIndex={galleryImages.length>1?0:undefined}>
              {galleryImages.map((src,i)=><div key={src} data-slide="" aria-hidden={activeImage!==i}>
                {Math.abs(i-activeImage)<=1 && <Image src={src} alt={[product.name,product.galleryLabels?.[src]].filter(Boolean).join(' · ')} fill priority={i===0}
                  sizes="(min-width:1024px) 50vw, 100vw" className="object-contain"/>}
              </div>)}
            </div> : <div className="w-full h-full flex items-center justify-center text-mitti italic">Studio photography coming soon</div>}
            {galleryImages.length>1 && <div className="absolute bottom-3 left-3"><PhotoControls name={product.name} step={rail.step} playback={playback}/></div>}
            <DetailViewer photos={galleryImages} selected={activeImage} onSelect={setActiveImage} name={product.name} onOpenChange={setInspecting}/>
            {onSale && (
              <span className="absolute top-4 left-4 badge-founder">ON SALE · -{discount}%</span>
            )}
            {galleryImages.length > 0 && product.arTryOnEligible && (
              <span className="absolute top-20 right-4 bg-madder/85 text-ivory text-[10px] px-3 py-1 font-ui tracking-widest">✦ AR TRY-ON</span>
            )}
          </div>
          {product.galleryLabels?.[galleryImages[activeImage]] && <p className="mt-2 font-ui text-sm text-mitti">{product.galleryLabels[galleryImages[activeImage]]}</p>}
          {product.video && (/^https?:\/\//.test(product.video) || /^\/(?!\/)/.test(product.video)) && <details className="mt-3 border-y border-mitti/20 py-3">
            <summary className="cursor-pointer font-ui text-sm">{product.aiTryOnEligible?'Watch the drape':'Watch the piece in motion'}</summary>
            {/youtu\.be|youtube\.com|vimeo\.com/i.test(product.video)
              ? <a className="inline-block my-2" href={product.video}>Open the original film</a>
              : <video className="mt-3 max-h-96 w-full bg-ivory" controls playsInline preload="none" src={product.video} aria-label={'Film of '+product.name}/>}
          </details>}
          {galleryImages?.length > 1 && (
            <div className="grid grid-cols-5 gap-2 mt-2">
              {galleryImages.map((img: string, i: number) => (
                <button key={i} aria-pressed={activeImage===i} aria-label={product.galleryLabels?.[img] || `View photograph ${i+1}`} onClick={() => setActiveImage(i)}
                  className={`aspect-square overflow-hidden bg-beige ${activeImage === i ? 'ring-2 ring-madder' : ''}`}>
                  <Image src={img} alt={product.galleryLabels?.[img] || ''} width={150} height={150} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
    </div>
  );
}

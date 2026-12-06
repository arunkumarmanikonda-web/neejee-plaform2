'use client';

import { useState } from 'react';
import { usePhotoRail } from '@/components/gallery/usePhotoRail';
import Link from 'next/link';
import { PhotoControls } from '@/components/gallery/PhotoControls';
import { usePhotoPlayback } from '@/components/gallery/usePhotoPlayback';
import { PublicShopImage } from '@/components/product/PublicShopImage';
import { ShareFind } from '@/components/product/ShareFind';
import styles from './HeroCarousel.module.css';

interface HeroBanner {
  id: string;
  title: string | null;
  subtitle: string | null;
  image: string | null;
  ctaText: string | null;
  ctaUrl: string | null;
}

interface Spotlight {
  name: string;
  title: string;
  subtitle: string | null;
  origin: string;
  image: string;
  price: string;
  href: string;
  curated: boolean;
  gallery: string[];
  material: string | null;
  roomHref: string | null;
  mirrorHref: string | null;
}

const fallback: HeroBanner = {
  id: 'default', title: 'Found. Personal.', subtitle: null,
  image: null, ctaText: 'Our story', ctaUrl: '/about',
};

export function HeroCarousel({ banners, spotlight }: { banners: HeroBanner[]; spotlight: Spotlight | null }) {
  const slides = banners.length || spotlight ? banners : [fallback];
  const count = slides.length + (spotlight ? 1 : 0);
  const rail = usePhotoRail(count);
  const { active, go } = rail;
  const piece = spotlight;
  const [photoIndex,setPhotoIndex]=useState(0);
  const playback = usePhotoPlayback(count, active, go, { intervalMs:9000, resumeAfterScroll:true });

  return (
    <section {...playback.regionProps} aria-label="Featured at NEEJEE" aria-roledescription="carousel" className={styles.hero} onKeyDown={rail.onKeyDown}>
      <div className="photo-rail" {...rail.props}>
      {piece && (
        <div data-slide="" className={styles.feature} aria-hidden={active!==0}
          ref={el=>{el?.toggleAttribute('inert',active!==0);}}>
          <div className={styles.copy}>
            <p className={styles.kicker}>{piece.curated ? 'Chosen by Nidhi' : 'New in the shop'}</p>
            <h2 className={styles.title}>{piece.title}</h2>
            {piece.subtitle && <p className={styles.line}>{piece.subtitle}</p>}
            <dl className={styles.facts}>{[['Origin',piece.origin],['Material',piece.material]].map(([label,value])=>value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <div className={styles.actions}><Link className={styles.cta} href={piece.href}>Shop this piece <span>{piece.price}</span></Link>
              {piece.roomHref && <Link className={styles.studioLink} href={piece.roomHref}>See it in my room</Link>}
              {piece.mirrorHref && <Link className={styles.studioLink} href={piece.mirrorHref}>Try it on in Aaina</Link>}</div>
            <ShareFind href={piece.href} name={piece.name}/>
          </div>
          <div className={styles.gallery} data-photo-gallery>
            <Link href={piece.href} aria-label={piece.name} className={styles.photo}>
              {(piece.gallery.length ? piece.gallery : [piece.image]).map((src,i)=>
                <img key={src} src={src} alt={i===photoIndex ? piece.name : ''} aria-hidden={i!==photoIndex}
                  className={styles.layer} data-visible={i===photoIndex} decoding="async" loading="lazy"/>)}

            </Link>
            {piece.gallery.length>1 && <div className={styles.film} aria-label="Photographs of the featured piece">
              {piece.gallery.map((src,i)=><button type="button" key={src} aria-label={'View photograph '+(i+1)} aria-pressed={photoIndex===i} onClick={()=>{setPhotoIndex(i);}}>
                <img src={src} alt="" loading="lazy"/></button>)}
            </div>}
          </div>
        </div>
      )}
      {slides.map((banner,i) => <div key={banner.id} data-slide="" className={styles.campaign}
        aria-hidden={active!==i+(piece?1:0)} ref={el=>{el?.toggleAttribute('inert',active!==i+(piece?1:0));}}>
          {banner.image && Math.abs(active-i-(piece?1:0))<=1 && <PublicShopImage src={banner.image} alt="" width={1440} height={780} sizes="100vw" loading="lazy"/>}
          <div className={styles.campaignCopy}>
            <p className={styles.kicker}>NEEJEE</p>
            <h2 className={styles.title}>{banner.title || 'Found. Personal.'}</h2>
            {banner.subtitle && <p className={styles.line}>{banner.subtitle}</p>}
            <Link className={styles.cta} href={banner.ctaUrl || '/products'}>{banner.ctaText || 'Explore the collection'}</Link>
          </div>
        </div>)}
      </div>
      {count > 1 && (
        <div className={styles.controls}>
          <PhotoControls name="Featured at NEEJEE" step={rail.step} playback={playback}/>
        </div>
      )}
    </section>
  );
}

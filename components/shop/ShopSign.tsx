'use client';
import { usePhotoRail } from '@/components/gallery/usePhotoRail';
import { usePhotoPlayback } from '@/components/gallery/usePhotoPlayback';
import { PhotoControls } from '@/components/gallery/PhotoControls';
import { PublicShopImage } from '@/components/product/PublicShopImage';
import type { EditSlug } from '@/lib/shop-edits';
import styles from './CollectionCover.module.css';

const covers = {
  sarees: { title: 'Sarees', hindi: 'साड़ियाँ', note: 'Browse by colour, craft and region.', image: '/brand/campaign/indigo-detail.webp', alt: 'Ivory dots and fine stripes in the folds of an indigo saree' },
  suits: { title: 'Suit sets', hindi: 'सूट', note: 'Kurtas, trousers and dupattas, worn together.', image: '/brand/study-views/wine-suit.webp', alt: 'Wine and ivory floral kurta, trousers and dupatta' },
  clothing: { title: 'Sarees & suits', hindi: 'पहनावा', note: 'Explore the collection.', image: '/brand/campaign/vermilion.webp', alt: 'Vermilion checks with a wine and gold border' },
  home: { title: 'Home & objects', hindi: 'घर', note: 'Brass, pottery and pieces for the table.', image: '/brand/house/home-objects.webp', alt: 'Brass urli, marigolds and a blue pottery jar on wood' },
  furniture: { title: 'Furniture', hindi: 'घर', note: 'Wood, colour and carved detail.', image: '/brand/journey-furniture.webp', alt: 'A decorated wooden bed with turned legs' },
} as const;

export function ShopSign({ department, photos = [] }: { department: EditSlug; photos?: {src:string;alt:string}[] }) {
  const c = covers[department];
  const textile = ['sarees','suits','clothing'].includes(department);
  const views = photos.length || textile ? photos : [{src:c.image,alt:c.alt}];
  const rail = usePhotoRail(views.length);
  const playback = usePhotoPlayback(views.length,rail.active,rail.go,{intervalMs:9000,resumeAfterScroll:true});
  return <header {...playback.regionProps} className={styles.cover} data-department={department} aria-label={c.title} aria-roledescription={views.length>1?'carousel':undefined}>
    {!!views.length && <div className={'photo-rail '+styles.track} {...rail.props} tabIndex={views.length>1?0:undefined} onKeyDown={rail.onKeyDown} aria-label={c.title+' photographs'}>
      {views.map((view,i)=><div key={view.src} data-slide="" aria-hidden={rail.active!==i}>
        {Math.abs(i-rail.active)<=1 && <PublicShopImage src={view.src} alt={view.alt} width={1440} height={440} sizes="100vw" priority={i===0}/>}
      </div>)}
    </div>}
    <div className={styles.copy}><span lang="hi">{c.hindi}</span><h1>{c.title}</h1><p>{c.note}</p></div>
    {views.length>1 && <div className={styles.controls}><PhotoControls name={c.title} step={rail.step} playback={playback}/></div>}
  </header>;
}

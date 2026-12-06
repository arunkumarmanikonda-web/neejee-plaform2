import Link from 'next/link';
import { TileGallery } from '@/components/product/TileGallery';
import { catalogueViews } from '@/lib/catalog/photo-views';
import { TileAdd } from '@/components/product/TileAdd';
import { buildPricing } from '@/lib/catalog/pricing-read';
import { formatINR } from '@/lib/money';
import type { ProductCardData } from '@/components/product/ProductCard';
import styles from './StockFeature.module.css';

export function StockFeature({piece,home,roomHref,mirrorHref}:{piece:ProductCardData;home:boolean;roomHref?:string|null;mirrorHref?:string|null}) {
  const views = catalogueViews(piece.images);
  return <section className={styles.feature} aria-label={home?"Home & objects":"More from Neejee"}>
    <div className={styles.photo}>
      <TileGallery name={piece.name} views={views} eager href={'/products/'+encodeURIComponent(piece.slug)}/>
    </div>
    <div className={styles.copy}><span>{home?<Link href="/edits/home">Home &amp; objects</Link>:"More from Neejee"}</span>
      <h1>{piece.name}</h1>{piece.poeticLine && <p>{piece.poeticLine}</p>}
      <strong>{formatINR(buildPricing(piece).effectivePrice)}</strong>
      <TileAdd slug={piece.slug} name={piece.name}/>
      <div className={styles.links}><Link href={'/products/'+encodeURIComponent(piece.slug)}>View piece details</Link>{roomHref && <Link href={roomHref}>See it in my room</Link>}{mirrorHref && <Link href={mirrorHref}>Try it in Aaina</Link>}</div>
    </div>
  </section>;
}

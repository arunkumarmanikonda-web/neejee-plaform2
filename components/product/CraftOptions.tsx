import Link from 'next/link';
import { PublicShopImage } from './PublicShopImage';

export type CraftOption = {id:string; slug:string; name:string; image:string|null};

type Props = {
  options?: CraftOption[];
  craft?: string | null;
  compact?: boolean;
  slug: string;
  collection?: {href: string; name: string};
};

export function CraftOptions({options = [], craft, compact, slug, collection}: Props) {
  if (!craft?.trim() && !options.length) return null;
  const title = 'Similar options';
  const detailsHref = '/products/' + encodeURIComponent(slug) + '#craft-options';
  if (!options.length) {
    if (compact) return <Link href={detailsHref} prefetch={false} className="my-2 inline-block text-sm text-madder underline underline-offset-4">{title}</Link>;
    return <section id="craft-options" aria-label={title} className="my-5 scroll-mt-40 border-y border-mitti/20 py-3">
      <h2 className="font-display text-xl">{title}</h2>
      <p className="mt-1 text-sm text-mitti">This piece has no other {craft} options yet.</p>
      <Link className="mt-2 inline-block text-sm text-madder underline underline-offset-4" href={collection?.href || '/products'}>
        {collection ? 'Browse ' + collection.name.toLowerCase() : 'Browse the catalogue'}
      </Link>
    </section>;
  }
  const shown = compact ? options.slice(0,3) : options;
  return <nav id={compact ? undefined : 'craft-options'} aria-label={title} className="my-4 scroll-mt-40">
    <p className="font-ui text-sm text-kohl mb-2">{title}</p>
    <ul className="flex flex-wrap items-center gap-2">{shown.map(option =>
      <li key={option.id}><Link href={'/products/'+encodeURIComponent(option.slug)} prefetch={false}
        className="inline-flex items-center gap-2 border border-mitti/30 rounded-sm p-1 hover:border-madder focus-visible:outline"
        title={option.name} aria-label={option.name}>
        {option.image && <PublicShopImage src={option.image} width={48} height={56} sizes="48px" loading="lazy" alt="" className="h-14 w-12 object-cover" />}
        {(!compact || !option.image) && <span className="text-sm px-1">{option.name}</span>}
      </Link></li>)}
      {compact && options.length>shown.length && <li><Link prefetch={false} className="underline text-sm" href={detailsHref}>View all {options.length}</Link></li>}
    </ul>
  </nav>;
}

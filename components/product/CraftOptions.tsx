import Link from 'next/link';
import { PublicShopImage } from './PublicShopImage';

export type CraftOption = {id:string; slug:string; name:string; image:string|null};

export function CraftOptions({options,craft,compact,slug}:{options?:CraftOption[];craft?:string|null;compact?:boolean;slug:string}) {
  if (!options?.length) return null;
  const title = craft ? 'More in '+craft : 'Similar pieces';
  const shown = compact ? options.slice(0,3) : options;
  return <nav id={compact ? undefined : 'craft-options'} aria-label={title} className="my-4">
    <p className="font-ui text-sm text-kohl mb-2">{title}</p>
    <ul className="flex flex-wrap items-center gap-2">{shown.map(option =>
      <li key={option.id}><Link href={'/products/'+encodeURIComponent(option.slug)} prefetch={false}
        className="inline-flex items-center gap-2 border border-mitti/30 rounded-sm p-1 hover:border-madder focus-visible:outline"
        title={option.name} aria-label={option.name}>
        {option.image && <PublicShopImage src={option.image} width={48} height={56} sizes="48px" loading="lazy" alt="" className="h-14 w-12 object-cover" />}
        {(!compact || !option.image) && <span className="text-sm px-1">{option.name}</span>}
      </Link></li>)}
      {compact && options.length>shown.length && <li><Link prefetch={false} className="underline text-sm" href={'/products/'+encodeURIComponent(slug)+'#craft-options'}>View all {options.length}</Link></li>}
    </ul>
  </nav>;
}

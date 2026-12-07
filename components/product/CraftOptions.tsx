import Link from 'next/link';
import { ArrowRight, Layers } from 'lucide-react';
import { PublicShopImage } from './PublicShopImage';
import styles from './CraftOptions.module.css';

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
  const shown = compact ? options.slice(0, 3) : options;
  const choices = shown.length > 0 && (
    <ul className={styles.choices}>
      {shown.map(option => (
        <li key={option.id}>
          <Link href={'/products/' + encodeURIComponent(option.slug)} prefetch={false}
            className={styles.choice} aria-label={option.name} title={option.name}>
            {option.image && <PublicShopImage src={option.image} width={64} height={76} sizes="64px"
              loading="lazy" alt="" className={styles.thumbnail} />}
            {(!compact || !option.image) && <span>{option.name}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );

  if (compact) return (
    <nav aria-label={title} className={styles.card}>
      <Link href={detailsHref} prefetch={false} className={styles.action}>
        <Layers size={18} aria-hidden="true" />
        <span>{title}{options.length > 0 && ' (' + options.length + ')'}</span>
        <ArrowRight size={18} aria-hidden="true" className={styles.arrow} />
      </Link>
      {choices}
    </nav>
  );

  return (
    <section id="craft-options" aria-labelledby="craft-options-title" className={styles.panel} tabIndex={-1}>
      <h2 id="craft-options-title" className={styles.title}><Layers size={23} aria-hidden="true" />{title}</h2>
      {choices || <>
        <p className={styles.note}>This piece has no other {craft} options yet.</p>
        <Link className={styles.browse} href={collection?.href || '/products'}>
          {collection ? 'Browse ' + collection.name.toLowerCase() : 'Browse the catalogue'}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </>}
    </section>
  );
}

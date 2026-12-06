'use client';

import { useEffect, useRef, useState } from 'react';
import { findSareeTerms, normalizeSareeText, sareeVocabulary } from '@/lib/saree-vocabulary';
import styles from './TextileGuide.module.css';

export function TextileGuide() {
  const guide = useRef<HTMLDetailsElement>(null);
  const [search, setSearch] = useState('');
  const [nearby, setNearby] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const section = guide.current;
    if (!section) return;
    function followLink() {
      if (['#saree-styles', '#textile-atlas'].includes(location.hash)) {
        setOpen(true);
        section?.scrollIntoView();
      }
    }
    followLink();
    window.addEventListener('hashchange', followLink);
    let observer: IntersectionObserver | undefined;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setNearby(true);
          observer?.disconnect();
        }
      }, {rootMargin: '120px'});
      observer.observe(section);
    } else {
      setNearby(true);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener('hashchange', followLink);
    };
  }, []);

  const query = normalizeSareeText(search);
  const matches = query ? findSareeTerms(search) : [];
  const rows = sareeVocabulary.filter(t => !query || matches.includes(t) || normalizeSareeText(
    [t.name, t.kind, t.origin, t.description, ...t.aliases, ...(t.searchOnlyAliases || [])].join(' ')
  ).includes(query));

  return <details id="saree-styles" className={styles.guide} ref={guide} open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Saree textile guide</summary>
    <span id="textile-atlas" className={styles.anchor}/>
    <label className={styles.search}>Find a weave, fabric or technique
      <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Try Bandhej, Ajrakh or Muga silk"/>
    </label>
    <dl className={styles.grid}>{rows.map(t =>
      <div key={t.id} className={styles.entry}>
        <dt><span className={styles.frame}>{nearby && open && <img src={'/textile-atlas/'+t.id+'.webp'} width={480} height={330} alt={t.name+' textile detail'} loading="lazy" decoding="async"/>}</span>
          <span className={styles.name}>{t.name} <small>{t.kind}</small></span>
        </dt>
        <dd className={styles.description}>{t.description}</dd>
        <dd className={styles.region}>{t.origin}</dd>
      </div>
    )}</dl>
    {!rows.length && <p role="status">No matching textile. Try a different spelling or region.</p>}
  </details>;
}

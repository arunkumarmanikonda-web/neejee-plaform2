'use client';

import { useEffect, useRef, useState } from 'react';
import { normalizeSareeText, sareeVocabulary, type SareeVocabularyEntry } from '@/lib/saree-vocabulary';
import styles from './TextileGuide.module.css';

const featuredIds = ['chanderi', 'bandhani', 'banarasi', 'organza'];
const featured = featuredIds.map(id => sareeVocabulary.find(style => style.id === id)!);
const allStyles = [...sareeVocabulary].sort((a,b) => a.name.localeCompare(b.name));
const collection = '/edits/sarees';
const photo = (id: string) => '/textile-atlas/' + id + '.webp';

export function TextileGuide() {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<SareeVocabularyEntry>();
  const [inStock, setInStock] = useState(false);
  const [showPhotos, setShowPhotos] = useState(false);
  const guide = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const section = guide.current;
    if (!section) return;
    if (['#textile-atlas','#saree-styles'].includes(location.hash)) section.scrollIntoView();
    if (!('IntersectionObserver' in window)) { setShowPhotos(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setShowPhotos(true);
        observer.disconnect();
      }
    }, {rootMargin:'150px'});
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!selected) return;
    dialog.current?.showModal();
    const controller = new AbortController();
    fetch('/api/saree-styles/'+selected.id, {signal:controller.signal})
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (!controller.signal.aborted) setInStock(data?.available === true); })
      .catch(() => {});
    return () => controller.abort();
  }, [selected]);

  const search = normalizeSareeText(query);
  const visible = expanded ? allStyles.filter(t => normalizeSareeText(
    [t.name,t.cue,t.description,t.origin,...t.aliases,...(t.searchOnlyAliases || [])].join(' ')
  ).includes(search)) : featured;

  return <section id="saree-styles" ref={guide} aria-labelledby="styles-heading" className={styles.guide}>
    <span id="textile-atlas" className={styles.anchor}/>
    <h2 id="styles-heading">Explore saree styles</h2>
    <p className={styles.intro}>Tap a photo to see what makes each style different.</p>
    {expanded && <label className={styles.search}>Search styles
      <input type="search" value={query} placeholder="Try silk, dots or Gujarat" onChange={e => setQuery(e.target.value)}/>
    </label>}
    <div className={styles.grid}>{visible.map(term =>
      <button key={term.id} type="button" className={styles.card} aria-haspopup="dialog"
        onClick={() => { setInStock(false); setSelected(term); }}>
        <span className={styles.frame}>{showPhotos && <img src={photo(term.id)} alt="" width={480} height={330} loading="lazy" decoding="async"/>}</span>
        <strong>{term.name}</strong><span className={styles.cue}>{term.cue}</span>
      </button>
    )}</div>
    {!visible.length && <p role="status">No styles found. <button className={styles.link} onClick={() => setQuery('')} type="button">Clear search</button></p>}
    <div className={styles.foot}>
      <button type="button" className={styles.more} aria-expanded={expanded} onClick={() => {
        if (expanded) guide.current?.scrollIntoView();
        setExpanded(!expanded); setQuery('');
      }}>{expanded ? 'Show fewer styles' : 'See all '+allStyles.length+' styles'}</button>
      <a className={styles.creditLink} href={collection+'/photo-credits'}>Photo credits</a>
    </div>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="style-name" aria-describedby="style-description"
      onClose={() => { setSelected(undefined); setInStock(false); }}
      onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}>
      {selected && <div className={styles.detail}>
        <img src={photo(selected.id)} alt={selected.name+' textile detail'} width={480} height={330}/>
        <button type="button" className={styles.close} autoFocus onClick={() => dialog.current?.close()}>Close</button>
        <div className={styles.copy}>
          <h3 id="style-name">{selected.name}</h3><p id="style-description">{selected.description}</p>
          <a className={styles.shop} href={collection+(inStock?'?textile='+encodeURIComponent(selected.name):'')+'#saree-collection'}
            onClick={() => dialog.current?.close()}>{inStock ? 'Shop '+selected.name+' sarees' : 'Browse all sarees'}</a>
        </div>
      </div>}
    </dialog>
  </section>;
}

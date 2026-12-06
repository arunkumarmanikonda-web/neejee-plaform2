'use client';

import { useState } from 'react';
import { findSareeTerms, normalizeSareeText, sareeVocabulary, type SareeTermKind } from '@/lib/saree-vocabulary';
import credits from '@/lib/textile-atlas-credits.json';
import styles from './TextileGuide.module.css';

const types = {all:'All textiles',tradition:'Traditions',technique:'Techniques',fabric:'Fabrics',material:'Materials'};
const batch = 6;

export default function TextileAtlasContent() {
  const [query,setQuery] = useState('');
  const [kind,setKind] = useState<keyof typeof types>('all');
  const [limit,setLimit] = useState(batch);
  const search = normalizeSareeText(query);
  const exact = query.trim() ? findSareeTerms(query) : [];
  const rows = sareeVocabulary.filter(t => (kind==='all' || kind===t.kind) &&
    (!search || exact.includes(t) || normalizeSareeText([t.name,t.origin,...t.aliases,...(t.searchOnlyAliases || [])].join(' ')).includes(search)));
  return <div className={styles.body}>
    <label className={styles.search}>Find a textile or region
      <input type="search" placeholder="Try Bandhej, silk or Gujarat" value={query} onChange={e=>{setQuery(e.target.value);setLimit(batch);}}/>
    </label>
    <div className={styles.filters} role="group" aria-label="Textile types">
      {(Object.keys(types) as ('all'|SareeTermKind)[]).map(k=><button type="button" aria-pressed={k===kind} key={k}
        onClick={()=>{setKind(k);setLimit(batch);}}>{types[k]}</button>)}
    </div>
    <p className={styles.count} role="status">{rows.length ? rows.length+' '+(rows.length===1?'textile':'textiles') : 'No textiles match this search.'}</p>
    {rows.length === 0 && <button type="button" className={styles.more} onClick={()=>{setKind('all');setQuery('');setLimit(batch);}}>Clear search and filters</button>}
    <div className={styles.grid}>{rows.slice(0,limit).map(term=>{
      const credit = credits[term.id as keyof typeof credits];
      return <details className={styles.card} key={term.id}><summary>
        <img src={'/textile-atlas/'+term.id+'.webp'} alt={term.name+' textile example'} width={480} height={330} loading="lazy" decoding="async"/>
        <span className={styles.name}>{term.name}<span aria-hidden="true" className={styles.expand}/></span><span className={styles.origin}>{term.origin}</span>
      </summary><div className={styles.note}><p>{term.description}</p>
        <a className={styles.shop} href={'/edits/sarees?textile='+encodeURIComponent(term.name)}>Find {term.name} sarees</a>
        <small><a href={credit.source}>{credit.title}</a>{credit.credit && ' · '+credit.credit} · {credit.licenseUrl?<a href={credit.licenseUrl}>{credit.license}</a>:credit.license} · cropped</small>
      </div></details>;
    })}</div>
    {limit<rows.length && <button type="button" className={styles.more} onClick={()=>setLimit(n=>n+batch)}>Show more textiles</button>}
  </div>;
}

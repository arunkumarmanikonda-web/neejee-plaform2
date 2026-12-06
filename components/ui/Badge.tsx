'use client';
import {useEffect,useId,useState} from 'react';
import {BADGE_BY_KEY,type BadgeMeta,type BadgeKey} from '@/lib/badges';

export interface BadgeRecord extends BadgeMeta {imageUrl?:string|null}
type Input=string|{key?:string|null;slug?:string|null;label?:string|null;source?:string|null};
type Size='sm'|'md'|'lg';
type Catalog=Record<string,BadgeRecord>;
const sizes={sm:37,md:52,lg:76};
const colors:Partial<Record<BadgeKey,string>>={FOUNDERS_EDIT:'#7c3f47',HANDLOOM_VERIFIED:'#485865',NEEJEE_SELECT:'#675136',LIMITED_DROP:'#745e3e',AUTHENTICITY_GUARANTEED:'#5a5944'};
const motifs:Record<BadgeKey,React.ReactNode>={
  FOUNDERS_EDIT:<><path d="M-11 11Q-6-5 11-12Q12 2-5 9L-11 11Zm2-2L8-9m-11 13-1-5m6 1 5-1"/><path d="M-11 14Q-2 11 8 13"/></>,
  HANDLOOM_VERIFIED:<><path d="M-11-9h22m-22 19h22M-9-7V8m4-15V8M0-7V8m5-15V8m4-15V8"/><path d="m-13 3 22-7 4 2-22 7z" fill="var(--seal-paper)"/></>,
  LIMITED_DROP:<><path d="m0-12 3 6 6-3-1 6 6 3-6 3 1 6-6-3-3 6-3-6-6 3 1-6-6-3 6-3-1-6 6 3z"/><circle r="3.3"/></>,
  NEEJEE_SELECT:<><path d="M-10 10V-9l19 19V-10m-22 0h6m13 0h6m-24 20h5"/><path d="m-1-11 1.5-3 1.5 3-1.5 3z"/></>,
  AUTHENTICITY_GUARANTEED:<><path d="M-10-8q5 1 10-4 5 5 10 4v8q-1 7-10 12Q-9 7-10 0z"/><path d="m-5 0 3.5 3.5 7-8"/></>,
  ARTISAN_MADE:<><path d="M-10 5q7-6 12-2l7-4q3-1 2 2L1 10q-4 2-12 0m6-11Q-4-9 5-11 5-3-2 0"/></>,
  FAIR_TRADE:<><path d="M0-11v21m-6 1h12M-11-7h22M-9-6l-5 9h10zM9-6 4 3h10z"/></>,
  SLOW_MADE:<><path d="M-8-11H8m-16 22H8M-6-9q0 5 6 9-6 4-6 9m12-18q0 5-6 9 6 4 6 9M-3 6h6"/></>,
};
function keyOf(input:Input) {
  if (typeof input!=='string' && input.source && input.source!=='badges' && input.source!=='badge') return '';
  const key=typeof input==='string'?input:input.key||input.slug||input.label||'';
  return key.toUpperCase().replace(/['’]/g,'').replace(/[^A-Z0-9]+/g,'_').replace(/^_|_$/g,'');
}
let pending:Promise<Catalog|null>|undefined;
function loadCatalog() {
  return pending??=fetch('/api/badges').then(async r=>{
    if (!r.ok) throw Error();
    const {badges}=await r.json();
    return Object.fromEntries(badges.map((b:BadgeRecord)=>[keyOf(b),b]));
  }).catch(()=>{pending=undefined;return null;});
}
const rosette=Array.from({length:144},(_,i)=>{
  const angle=i*Math.PI/72, radius=31+0.85*Math.cos(angle*24);
  return (i?'L':'M')+(36+radius*Math.cos(angle)).toFixed(2)+' '+(36+radius*Math.sin(angle)).toFixed(2);
}).join(' ')+'Z';

export function Badge({badge,size='md'}:{badge:BadgeRecord;size?:Size}) {
  const id=useId().replace(/:/g,''),px=sizes[size];
  return <span className="inline-flex shrink-0 items-center align-middle" title={badge.label+' · '+badge.description}
    style={{width:px,height:px,color:colors[badge.key]||'#725640','--seal-paper':'#faf5e9'} as React.CSSProperties}>
    {badge.imageUrl?<img src={badge.imageUrl} alt={badge.label} width={px} height={px} className="h-full w-full object-contain"/>:
      <svg viewBox="0 0 72 72" width={px} height={px} role="img" aria-label={badge.label}>
        <defs><path id={id+'a'} d="M 14,41 A 22.6,22.6 0 1,1 58,41"/><path id={id+'b'} d="M 13,43 A 25,25 0 0,0 59,43"/></defs>
        <path d={rosette} fill="var(--seal-paper)" stroke="currentColor" strokeWidth="1.3"/>
        <circle cx="36" cy="36" r="28.4" fill="none" stroke="currentColor" strokeWidth=".55"/>
        <circle cx="36" cy="36" r="18" fill="none" stroke="currentColor" strokeWidth=".55" strokeDasharray="1.5 2.6"/>
        <g fill="currentColor" fontFamily="Georgia,serif" textAnchor="middle">
          <text fontSize={badge.label.length>18?'5.8':'6.7'} letterSpacing=".6"><textPath href={'#'+id+'a'} startOffset="50%">{badge.label.toUpperCase()}</textPath></text>
          <text fontSize="6.8" letterSpacing="2"><textPath href={'#'+id+'b'} startOffset="50%">NEEJEE</textPath></text>
          <circle cx="10.8" cy="37.5" r="1"/><circle cx="61.2" cy="37.5" r="1"/>
        </g>
        <g transform="translate(36 36)" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
          {motifs[badge.key]||motifs.NEEJEE_SELECT}
        </g>
      </svg>}
  </span>;
}
export function BadgeRow({badges,size='md',className='',limit}:{badges:Input[]|null|undefined;size?:Size;className?:string;limit?:number}) {
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const hasBadges=!!badges?.length;
  useEffect(()=>{let active=true;if(hasBadges)void loadCatalog().then(c=>{if(active)setCatalog(c);});return ()=>{active=false;};},[hasBadges]);
  const keys=[...new Set((badges||[]).filter(Boolean).map(keyOf).filter(Boolean))];
  const marks=keys.map(k=>catalog?catalog[k]:BADGE_BY_KEY[k as BadgeKey]).filter(Boolean).slice(0,limit??keys.length);
  if (!marks.length) return null;
  return <div className={'flex flex-wrap items-center gap-1.5 '+className}>{marks.map(b=><Badge key={b.key} badge={b} size={size}/>)}</div>;
}
export function BadgeChip({badgeKey}:{badgeKey:string}) {return <BadgeRow badges={[badgeKey]} size="sm"/>;}
export function BadgeChipRow({badges}:{badges:Input[]|null|undefined}) {return <BadgeRow badges={badges} size="sm" limit={2}/>;}

'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X, Send } from 'lucide-react';
import { pitariTopics, type PitariReply } from '@/lib/pitari';
import styles from './Pitari.module.css';
import { chatLanguage, languageNames, sakhiLanguages, type SakhiLanguage } from '@/lib/sakhi-language';
import { stylingConsultation } from '@/lib/sakhi-styling-chat';
import { sakhiQuickReply } from '@/lib/sakhi-quick-reply';
import { readSakhiAnswer, sakhiStreamType } from '@/lib/sakhi-stream';
import { sakhiCompliment } from '@/lib/sakhi-compliments';
import { SakhiAvatar, type SakhiExpression } from './SakhiAvatar';
import { SakhiDetails } from './SakhiDetails';

type Turn = { question: string; answer: PitariReply; failed?:boolean; quick?:boolean };
const eventName = 'neejee:ask-pitari';

export function Pitari({ showLauncher = true, identity, name }: { showLauncher?: boolean; identity?: string | null; name?: string | null } = {}) {
  const pathname = usePathname();
  const activeProduct = pathname?.match(/^\/products\/([^/]+)\/?$/)?.[1];
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [isOpen,setIsOpen]=useState(false);
  const [language,setLanguage]=useState<SakhiLanguage|'Auto'>('Auto');
  const [detected,setDetected]=useState<SakhiLanguage>('English');
  const voice=language==='Auto' ? detected : language;
  const [guest,setGuest]=useState<string|null>(null);
  const [expiredIdentity,setExpiredIdentity]=useState<string|null>(null);
  const currentIdentity=identity && expiredIdentity===identity ? null : identity;
  const canChat=Boolean(currentIdentity || (currentIdentity===null && guest));
  const [queued,setQueued]=useState('');
  const [expression,setExpression]=useState<SakhiExpression>('listening');
  const reactionTimer=useRef<ReturnType<typeof setTimeout>>();
  const reactTo=useCallback((value: SakhiExpression, duration: number)=>{
    clearTimeout(reactionTimer.current);
    setExpression(value);
    reactionTimer.current=setTimeout(()=>setExpression('listening'),duration);
  },[]);
  useEffect(()=>()=>clearTimeout(reactionTimer.current),[]);
  useEffect(()=>{
    if (!isOpen || currentIdentity!==null || guest!==null) return;
    const controller=new AbortController();
    fetch('/api/pitari/profile',{cache:'no-store',signal:controller.signal})
      .then(async r=>r.ok ? await r.json() : null)
      .then(data=>{if(!controller.signal.aborted)setGuest(data?.guest && typeof data.firstName==='string' ? data.firstName : '');})
      .catch(()=>{if(!controller.signal.aborted)setGuest('');});
    return ()=>controller.abort();
  },[isOpen,currentIdentity,guest]);
  const publicHistory=useRef<{question:string;answer:string}[]>([]);
  const lastIdentity = useRef<string | null>();
  const order = useRef<string>();
  const version = useRef(0);
  const clear = useCallback(() => {
    version.current++;
    request.current?.abort(); setDraft('');
    publicHistory.current=[];
    busy.current=false;
    order.current=undefined;
    piece.current=undefined;
    setTurns([]); setInput(''); setPending(''); setQueued('');
  },[]);
  const busy = useRef(false);
  const piece = useRef<string>();
  const [turns,setTurns] = useState<Turn[]>([]);
  const [pending,setPending] = useState('');
  const [draft,setDraft] = useState('');
  const request=useRef<AbortController>();
  const [input,setInput] = useState('');
  useEffect(()=>{
    if (identity === undefined) return;
    if (lastIdentity.current !== undefined && lastIdentity.current !== identity) {
      clear(); setGuest(null); setExpiredIdentity(null);
    }
    lastIdentity.current=identity;
  },[identity,clear]);
  useEffect(()=>()=>request.current?.abort(),[]);
  const ask = useCallback(async (q: string, retry=false) => {
    const question = q.trim().slice(0,320);
    if (!question || busy.current) return;
    if (!canChat) {setQueued(question);return;}
    if (sakhiCompliment(question)) reactTo('smile',4800);
    const replyLanguage=chatLanguage(language,question,turns);
    setDetected(replyLanguage);
    setInput('');
    const styling=stylingConsultation(question,publicHistory.current,replyLanguage,Boolean(piece.current));
    const quick=styling?.instant ? styling.reply : sakhiQuickReply(question,replyLanguage,currentIdentity ? name : guest,turns.at(-1)?.answer.text,Boolean(piece.current || styling));
    if (quick) {
      // Keep the topic for the next turn without sending the shopper's greeting name to the model.
      const publicText=styling?.instant ? quick.text : sakhiQuickReply(question,replyLanguage,undefined,turns.at(-1)?.answer.text)?.text || quick.text;
      publicHistory.current=[...publicHistory.current,{question,answer:publicText}].slice(-5);
      setTurns(prev=>[...prev.slice(-15),{question,answer:quick,quick:true}]);
      return;
    }
    if (retry) setTurns(prev=>prev.at(-1)?.failed ? prev.slice(0,-1) : prev);
    const id=version.current;
    busy.current=true;
    setPending(question); setDraft('');
    const controller=new AbortController();
    request.current=controller;
    const timeout=window.setTimeout(()=>controller.abort(),15000);
    try {
      const locationSlug=window.location.pathname.match(/^\/products\/([^/]+)\/?$/)?.[1];
      const variant=locationSlug===piece.current ? new URLSearchParams(window.location.search).get('variant') : undefined;
      const res = await fetch('/api/pitari',{method:'POST',headers:{'Content-Type':'application/json',Accept:sakhiStreamType},body:JSON.stringify({message:question,language:replyLanguage,piece:piece.current,order:order.current,variant,history:publicHistory.current}),signal:controller.signal});
      const response = await readSakhiAnswer(res,value=>{if(id===version.current)setDraft(value);});
      if (id!==version.current) return;
      if (res.status===403 && 'code' in response && response.code==='INTRODUCTION_REQUIRED') {
        clear(); setGuest(''); setExpiredIdentity(identity || null); setQueued(question); return;
      }
      const answer: PitariReply = response;
      if (typeof answer.text !== 'string' || !Array.isArray(answer.links)) throw Error();
      if (res.ok && !answer.order && !order.current && !answer.links.some(l=>l.href.includes('/orders') || l.href.includes('/help/track') || l.href.includes('/account'))) publicHistory.current=[...publicHistory.current,{question,answer:answer.text.slice(0,360)}].slice(-5);
      order.current=answer.order;
      if (answer.piece) piece.current=answer.piece;
      setTurns(prev=>[...prev.slice(-15),{question,answer,failed:!res.ok}]);
    } catch {
      if (id!==version.current) return;
      const message=replyLanguage==='Hinglish'?'Mera jawaab beech mein ruk gaya. Dobara try karein?':'My reply was interrupted. Shall we try that again?';
      setTurns(prev=>[...prev.slice(-15),{question,answer:styling?.reply || {text:message,links:[]},failed:true}]);
    } finally {
      clearTimeout(timeout);
      if (id===version.current) { busy.current=false; setPending(''); setDraft(''); }
    }
  },[canChat,identity,currentIdentity,name,guest,turns,reactTo,clear,language]);
  useEffect(()=>{
    if (!isOpen || !canChat || !queued || busy.current) return;
    setQueued(''); void ask(queued);
  },[isOpen,canChat,queued,ask,pending]);
  useEffect(()=>{
    const open = (e:Event) => {
      if (!dialog.current?.open) {dialog.current?.showModal();reactTo('hello',1700);}
      setIsOpen(true);
      const q=(e as CustomEvent<string>).detail;
      if (activeProduct) piece.current=activeProduct;
      if(typeof q==='string' && q.trim()) setQueued(q);
    };
    const onHide = () => { dialog.current?.close(); clear(); };
    if (new URLSearchParams(location.search).get('ask')==='sakhi') {
      open(new Event(eventName));
    }
    window.addEventListener('pagehide',onHide);
    window.addEventListener(eventName,open);
    return ()=>{window.removeEventListener(eventName,open); window.removeEventListener('pagehide',onHide);};
  },[activeProduct,clear,reactTo]);
  useEffect(()=>{if(dialog.current?.open) end.current?.scrollIntoView({block:'nearest'});},[turns,pending]);
  return <>
    {showLauncher && pathname==='/' && <button type="button" className={styles.launch} title="Ask Sakhi" aria-label="Ask Sakhi, shopping help" aria-haspopup="dialog" onClick={()=>window.dispatchEvent(new CustomEvent(eventName))}>
      <SakhiAvatar size={38}/> Ask Sakhi
    </button>}
    <dialog ref={dialog} onClose={()=>{
      setIsOpen(false); setQueued('');
      if (pending || turns.some(t=>t.answer.order || t.answer.links.some(l=>l.href.startsWith('/orders/') || l.href.includes('tab=orders')))) clear();
      const url=new URL(location.href);
      if (url.searchParams.get('ask')==='sakhi') {
        url.searchParams.delete('ask');
        history.replaceState(history.state,'',url);
      }
    }} className={styles.dialog} aria-labelledby="pitari-heading" onClick={e=>{if(e.target===dialog.current) dialog.current.close();}}>
      <div className={styles.panel}>
        <header>
          <SakhiAvatar className={styles.avatar} size={64} expression={expression}/><div><h2 id="pitari-heading">Sakhi</h2><p>Your Neejee AI companion</p></div>
          <button autoFocus aria-label="Close shopping help" onClick={()=>dialog.current?.close()}><X size={22}/></button></header>
        <label className={styles.language}>Chat language
          <select value={language} onChange={e=>setLanguage(e.target.value as SakhiLanguage|'Auto')}>
            <option value="Auto">Auto-detect</option>{sakhiLanguages.map(l=><option key={l} value={l}>{languageNames[l]}</option>)}
          </select>
        </label>
        <div className={styles.history} role="log" aria-live="polite" aria-relevant="additions text">
          <SakhiDetails key={currentIdentity===undefined?'loading':currentIdentity||'guest'} identity={currentIdentity} guest={currentIdentity ? null : guest} onGuestSaved={setGuest} language={voice} open={isOpen} turnCount={turns.filter(t=>!t.failed && !t.quick).length} onOpen={()=>window.dispatchEvent(new CustomEvent(eventName))}/>
          {turns.map((t,i)=><div className={styles.turn} key={i}><b>{t.question}</b><p>{t.answer.text}</p>
            {t.failed && i===turns.length-1 && !pending && <button type="button" className={styles.retry} onClick={()=>void ask(t.question,true)}>Try again</button>}
            {t.answer.links.map(link=><Link key={link.href} href={link.href} onClick={()=>dialog.current?.close()}>{link.label}</Link>)}</div>)}
          {pending && <div className={styles.turn}><b>{pending}</b><p>{draft || (voice==='Hinglish'?'Ek pal…':'One moment…')}</p></div>}<div id="sakhi-profile-follow-up"/><div ref={end}/>
        </div>
        <Link href="/help/contact" className={styles.contact}>Contact the Neejee team</Link>
        {canChat && <><div className={styles.prompts}>{(activeProduct ? ["What comes with this piece?", "Where is it from?", "How do I care for it?"] : voice==='Hinglish' ? ['Saree kaise style karun?', 'Mera order kahan hai?', 'Thodi gupshup karein?'] : pitariTopics).map(q=><button key={q} disabled={!!pending} onClick={()=>void ask(q)}>{q}</button>)}</div>
        <form className={styles.composer} onSubmit={e=>{e.preventDefault();void ask(input);}}>
          <input aria-label="Your shopping question" placeholder={voice==='Hinglish'?'Bolo, kya chal raha hai?':'Ask Sakhi…'} maxLength={320} value={input} onChange={e=>setInput(e.target.value)}/>
          <button type="submit" disabled={!!pending || !input.trim()} aria-label="Send question"><Send size={19}/></button>
        </form></>}
      </div>
    </dialog>
  </>;
}

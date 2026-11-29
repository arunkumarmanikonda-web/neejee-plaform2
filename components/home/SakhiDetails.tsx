'use client';
import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { socialStarter, type SakhiLanguage } from '@/lib/sakhi-language';
import { SakhiAvatar } from './SakhiAvatar';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { profilePrompts, type ProfileField, type SakhiWelcome } from '@/lib/sakhi-profile';
import styles from './Pitari.module.css';

function stored(key:string) { try {return sessionStorage.getItem(key) || '';} catch {return '';} }
function remember(key:string,value:string) {try {sessionStorage.setItem(key,value);} catch {}}
const months=Array.from({length:12},(_,i)=>new Date(Date.UTC(2000,i,1)).toLocaleDateString('en-IN',{month:'long',timeZone:'UTC'}));
const post=(body:unknown,signal?:AbortSignal)=>fetch('/api/pitari/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal,cache:'no-store'});

export function SakhiDetails({identity,open,turnCount,onOpen,guest,onGuestSaved,language}:{language:SakhiLanguage;guest:string|null;onGuestSaved:(name:string)=>void;identity:string|null|undefined;open:boolean;turnCount:number;onOpen:()=>void}) {
  const [profile,setProfile]=useState<SakhiWelcome|null>(null);
  const [field,setField]=useState<ProfileField|null>(null);
  const [notice,setNotice]=useState(''), [error,setError]=useState(''), [saving,setSaving]=useState(false);
  const [promptHost,setPromptHost]=useState<HTMLElement|null>(null);
  useEffect(()=>{if(open)setPromptHost(document.getElementById('sakhi-profile-follow-up'));},[open]);
  useEffect(()=>{if(field && open)promptHost?.scrollIntoView({block:'nearest'});},[field,open,promptHost]);
  const [toast,setToast]=useState(false), [month,setMonth]=useState('');
  const inviteRequested=useRef(false), requestId=useRef('');
  const active=useRef(true);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;};},[]);
  useEffect(()=>{
    if (!identity) return;
    const controller=new AbortController();
    let loadedDay='';
    const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const refresh=async()=>{
      if (document.visibilityState==='hidden' || loadedDay===today()) return;
      try {
        const r=await fetch('/api/pitari/profile',{cache:'no-store',signal:controller.signal});
        if (!r.ok) return;
        const data:SakhiWelcome=await r.json();
        if (controller.signal.aborted || !Array.isArray(data.missing)) return;
        loadedDay=data.day;
        setProfile(data);setToast(false);
        const key='neejee-sakhi-wish:'+identity;
        if (data.wish && stored(key)!==data.day) {setToast(true);remember(key,data.day);}
      } catch {}
    };
    void refresh();
    const timer=window.setInterval(()=>{void refresh();},60_000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[identity]);
  useEffect(()=>{
    if (!open || !identity || !profile?.missing.length || profile.wish || !turnCount || inviteRequested.current) return;
    inviteRequested.current=true;
    post({action:'invite'}).then(r=>r.json()).then(d=>{
      if (active.current && d.field && Object.hasOwn(profilePrompts,d.field)) setField(d.field);
    }).catch(()=>{});
  },[identity,open,turnCount,profile]);
  function skip() {
    setError('');setField(null);
  }
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (saving) return;
    const values=new FormData(e.currentTarget);
    setSaving(true);setError('');
    try {
      let r:Response;
      if (!identity) {
        requestId.current ||= crypto.randomUUID();
        r=await post({action:'introduce',requestId:requestId.current,name:values.get('name'),email:values.get('email'),phone:values.get('phone'),remember:true});
      } else if (field==='birthday' || field==='anniversary') {
        r=await post({action:'remember',field,value:month+'-'+values.get('day')});
      } else if (field) {
        r=await fetch('/api/me',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({[field]:values.get('value')})});
      } else return;
      const data=await r.json();
      if (!active.current) return;
      if (!r.ok) {
        if (!identity && r.status===409) requestId.current='';
        throw Error(data.error || 'I couldn’t save that just now.');
      }
      if (!identity) {
        if (!data.saved || !data.firstName) throw Error('Please try your introduction again.');
        onGuestSaved(data.firstName);
      } else {
        if (data.day) setProfile(data);
        else if (field==='name') setProfile(p=>p && ({...p,name:String(values.get('value')).trim().split(/\s+/)[0]}));
        setField(null);setNotice('Thank you for telling me. I’ve saved that to your profile.');
      }
    } catch (e) {if(active.current)setError(e instanceof Error?e.message:'Something interrupted the save. Please try again.');}
    finally {if(active.current)setSaving(false);}
  }
  const name=profile?.name || guest;
  const intro=identity===null && guest==='';
  const greeting=identity===undefined || (identity===null && guest===null) ? 'One moment while I get ready…'
    : intro ? language==='Hinglish'?'Namaste! Main Sakhi hoon. Aapko kis naam se bulaun?':'Namaste, I’m Sakhi. What should I call you?'
    : language==='Hinglish' ? (name?'Arre '+name+', ':'')+'aaj kya mood hai? Outfit decide karein ya thodi baatein?'
    : name && language==='English' ? 'Lovely to see you, '+name+'. What’s on your mind today?' : socialStarter('hello',language);
  return <>
    {profile?.wish && toast && !open && createPortal(<aside className={styles.wishToast} aria-label="A wish from Sakhi">
      <SakhiAvatar size={44} expression="smile"/><div><strong>A wish from Sakhi</strong><p>{profile.wish}</p><button onClick={()=>{setToast(false);onOpen();}}>Chat with Sakhi</button></div>
      <button aria-label="Dismiss wish" onClick={()=>setToast(false)}><X size={17}/></button></aside>,document.body)}
    <p className={styles.welcome}>{profile?.wish || greeting}</p>
    {intro && <form className={styles.details} onSubmit={save}>
      <p>{language==='Hinglish'?'Chat se pehle apna naam, email aur mobile number batayein. Main ye details Neejee ke saath save karungi.':'Before we chat, please share your name, email and mobile number. I’ll save these details with Neejee and greet you by name.'}</p>
      <label>Your name<input name="name" autoComplete="given-name" maxLength={100} required/></label>
      <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
      <label>Mobile number<input name="phone" type="tel" autoComplete="tel" maxLength={24} required/></label>
      {error && <p role="alert">{error}</p>}
      <div><button disabled={saving}>{saving ? 'Saving…' : 'Save and chat'}</button><Link href={'/login?next='+encodeURIComponent(window.location.pathname+'?ask=sakhi')}>Sign in instead</Link></div>
    </form>}
    {notice && <p role="status" className={styles.note}>{notice}</p>}
    {field && promptHost && createPortal(<form className={styles.details} onSubmit={save}>
      <p>{profilePrompts[field]}</p>
      {field==='anniversary'||field==='birthday' ? <div className={styles.dateFields}>
        <label>Month<select required value={month} onChange={e=>setMonth(e.target.value)}><option value="">Month</option>{months.map((m,i)=><option key={m} value={String(i+1).padStart(2,'0')}>{m}</option>)}</select></label>
        <label>Day<select required name="day" defaultValue=""><option value="">Day</option>{Array.from({length:month?new Date(Date.UTC(2000,Number(month),0)).getUTCDate():31},(_,i)=><option key={i} value={String(i+1).padStart(2,'0')}>{i+1}</option>)}</select></label></div> :
        <label>{field==='name'?'Your name':field==='phone'?'Mobile number':'Email'}<input name="value" required type={field==='email'?'email':field==='phone'?'tel':'text'} maxLength={field==='phone'?24:field==='name'?100:254}/></label>}
      {error && <p role="alert">{error}</p>}
      <div><button disabled={saving}>Remember this</button><button type="button" onClick={skip} disabled={saving}>Another time</button></div>
    </form>,promptHost)}
  </>;
}

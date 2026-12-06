'use client';

import { lazy, Suspense, useEffect, useState } from 'react';
import { SakhiAvatar } from './SakhiAvatar';
import styles from './Pitari.module.css';

const loadChat = () => import('./Pitari').then(module => ({default: module.Pitari}));
const Chat = lazy(loadChat);
const eventName = 'neejee:ask-pitari';

export function SakhiLauncher({home, identity, name}: {home:boolean; identity?:string|null; name?:string|null}) {
  const [firstQuestion, setFirstQuestion] = useState<string>();
  // Signed-in members still receive their personal occasion greeting on the shop.
  const [checkGreeting,setCheckGreeting] = useState(false);
  useEffect(() => {
    if (!identity) {setCheckGreeting(false);return;}
    const timer=window.setTimeout(()=>setCheckGreeting(true),1500);
    return ()=>window.clearTimeout(timer);
  },[identity]);
  useEffect(() => {
    if (firstQuestion !== undefined) return;
    const open = (event: Event) => {
      const question = (event as CustomEvent).detail;
      setFirstQuestion(typeof question === 'string' ? question : '');
    };
    window.addEventListener(eventName,open);
    if (new URLSearchParams(location.search).get('ask') === 'sakhi') setFirstQuestion('');
    return () => window.removeEventListener(eventName,open);
  }, [firstQuestion]);
  return <>
    {home && <button type="button" className={styles.launch} title="Ask Sakhi" aria-label="Ask Sakhi, shopping help" aria-haspopup="dialog"
      onPointerEnter={loadChat} onFocus={loadChat} onClick={()=>window.dispatchEvent(new CustomEvent(eventName))}>
      <SakhiAvatar size={38}/> Ask Sakhi
    </button>}
    {(firstQuestion !== undefined || checkGreeting) && <Suspense fallback={firstQuestion !== undefined ? <p role="status" className={styles.opening}>Opening Sakhi…</p> : null}>
      <Chat initialQuestion={firstQuestion} identity={identity} name={name}/>
    </Suspense>}
  </>;
}

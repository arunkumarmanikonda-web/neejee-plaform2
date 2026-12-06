'use client';

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import styles from './TextileGuide.module.css';

const Atlas = lazy(() => import('./TextileAtlasContent'));

export function TextileGuide() {
  const [opened,setOpened] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const followLink = () => {
      if (location.hash === '#textile-atlas' && details.current) details.current.open = true;
    };
    followLink();
    window.addEventListener('hashchange',followLink);
    return () => window.removeEventListener('hashchange',followLink);
  }, []);
  return <details id="textile-atlas" ref={details} className={styles.guide}
    onToggle={event=>{if(event.currentTarget.open) setOpened(true);}}>
    <summary><span>The Saree Textile Atlas</span><span aria-hidden="true" className={styles.expand}/></summary>
    {opened && <Suspense fallback={<p role="status">Opening the atlas…</p>}><Atlas/></Suspense>}
  </details>;
}

'use client';

import { useEffect, useRef, useState } from 'react';

export function usePhotoPlayback(count: number, active: number, select: (index: number) => void,
  { resumeAfterScroll = false, intervalMs = 4800, suspended = false }: { suspended?: boolean; resumeAfterScroll?: boolean; intervalMs?: number } = {}) {
  const region = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [tabVisible, setTabVisible] = useState(false);
  const [pointerDown, setPointerDown] = useState(false);

  useEffect(() => {
    if (!pointerDown) return;
    const release = () => setPointerDown(false);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('blur', release);
    };
  }, [pointerDown]);

  useEffect(() => {
    const el = region.current;
    if (!el || count < 2) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReduced(motion.matches);
    const syncTab = () => setTabVisible(!document.hidden);
    syncMotion();
    syncTab();
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.15 });
    observer.observe(el);
    motion.addEventListener('change', syncMotion);
    document.addEventListener('visibilitychange', syncTab);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', syncMotion);
      document.removeEventListener('visibilitychange', syncTab);
    };
  }, [count]);

  useEffect(() => {
    if (count < 2 || suspended || reduced || paused || hovered || pointerDown || !visible || !tabVisible) return;
    const timer = window.setTimeout(() => select((active + 1) % count), intervalMs);
    return () => clearTimeout(timer);
  }, [count, active, select, intervalMs, suspended, reduced, paused, hovered, pointerDown, visible, tabVisible]);

  return {
    controls: count > 1 && !reduced, paused, toggle: () => setPaused(value => !value),
    regionProps: {
      ref: region,
      onPointerUpCapture: () => setPointerDown(false),
      onPointerCancelCapture: () => setPointerDown(false),
      onPointerEnter: (event: React.PointerEvent<HTMLDivElement>) => { if (event.pointerType === 'mouse') setHovered(true); },
      onPointerLeave: () => setHovered(false),
      onFocusCapture: (event: React.FocusEvent<HTMLDivElement>) => {
        const target = event.target as Element;
        if (!target.closest('[data-playback]') && (!resumeAfterScroll || target.matches(':focus-visible'))) setPaused(true);
      },
      onPointerDownCapture: (event: React.PointerEvent<HTMLDivElement>) => {
        if ((event.target as Element).closest('[data-playback]')) return;
        if (resumeAfterScroll) setPointerDown(true);
        else setPaused(true);
      },
    },
  };
}

'use client';
// Currency context provider.
// Starts in INR so the root layout remains cacheable, then performs one
// lightweight geo lookup on first visit unless the customer has chosen a
// currency explicitly. Manual choice is persisted in localStorage.
import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { CURRENCIES, DEFAULT_CURRENCY, formatCurrency as formatPaise, paiseToDisplay } from '@/lib/currency';

const STORAGE_KEY = 'neejee.currency';
const DETECTED_KEY = 'neejee.detectedCurrency';

interface CurrencyContextValue {
  currency: string;
  setCurrency: (code: string) => void;
  format: (paise: number) => string;
  toDisplay: (paise: number) => number;
  symbol: string;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: DEFAULT_CURRENCY,
  setCurrency: () => {},
  format: (p: number) => formatPaise(p, DEFAULT_CURRENCY),
  toDisplay: (p: number) => paiseToDisplay(p, DEFAULT_CURRENCY),
  symbol: CURRENCIES[DEFAULT_CURRENCY].symbol,
});

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState(DEFAULT_CURRENCY);

  const manualSelection = useRef(false);

  useEffect(() => {
    let cancelled = false;

    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored && CURRENCIES[stored]) {
        setCurrencyState(stored);
        return () => { cancelled = true; };
      }
      const detected = sessionStorage.getItem(DETECTED_KEY);
      if (detected && Object.hasOwn(CURRENCIES,detected)) {
        setCurrencyState(detected);
        return;
      }
    } catch {}

    fetch('/api/geo/currency', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const detected = data?.currency;
        if (!cancelled && !manualSelection.current && typeof detected === 'string' && Object.hasOwn(CURRENCIES,detected)) {
          try { sessionStorage.setItem(DETECTED_KEY,detected); } catch {}
          setCurrencyState(detected);
        }
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, []);

  const setCurrency = (code: string) => {
    if (!Object.hasOwn(CURRENCIES,code)) return;
    manualSelection.current = true;
    setCurrencyState(code);
    try { localStorage.setItem(STORAGE_KEY, code); } catch {}
  };

  const cfg = CURRENCIES[currency] || CURRENCIES[DEFAULT_CURRENCY];

  return (
    <CurrencyContext.Provider
      value={{
        currency,
        setCurrency,
        symbol: cfg.symbol,
        format: (p: number) => formatPaise(p, currency),
        toDisplay: (p: number) => paiseToDisplay(p, currency),
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

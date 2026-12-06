'use client';
import type { SavedAddress } from '@/components/account/AddressBook';

import { bagIdentity, clearBrowserAttempt, newBrowserAttempt, readBrowserAttempt, recoverCodOrder, type BrowserAttempt } from '@/lib/checkout/cod-browser';
import { Suspense, useCallback, useId, useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { HouseHeading } from '@/components/checkout/HouseHeading';
import Link from 'next/link';
import Image from 'next/image';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { CollectionCheckout } from '@/components/checkout/CollectionCheckout';
import { useClientReady } from '@/lib/use-client-ready';
import { reviewCart, useCart } from '@/lib/cart-store';
import { formatINR } from '@/lib/money';
import { Check, ShieldCheck } from 'lucide-react';
import { readUtm } from '@/lib/analytics';

export const dynamic = 'force-dynamic';

const STEPS = ['ADDRESS', 'SHIPPING', 'PAYMENT'] as const;
type Step = typeof STEPS[number];

type CheckoutQuote = {
  subtotal:number; wrap:number; rates:{STANDARD:number; EXPRESS:number}; shippingPaise:number;
  discountPaise:number; pointsRedeemed:number; pointsValuePaise:number; total:number;
  codAvailable:boolean; lineTotals:number[]; loyalty:{balance:number;maxUsable:number;maxPaiseValue:number} | null;
};

function CheckoutInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const recoverId = sp?.get('recover');

  const {
    items,
    itemsSubtotal,
    giftWrapPaise,

    couponCode,
    clear,
    giftWrap,
    personalNote,
    replaceCart,
    setGiftWrap,
    setPersonalNote,
    applyCoupon,
    removeCoupon,
  } = useCart();

  const [step, setStep] = useState<Step>('ADDRESS');
  const [submitting, setSubmitting] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState('');
  const [me, setMe] = useState<any>(null);

  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const accountId = me?.id;
  useEffect(() => {
    setSavedAddresses([]);
    if (!accountId) return;
    const ctrl = new AbortController();
    fetch('/api/account/addresses', { signal:ctrl.signal, cache:'no-store' })
      .then(res => res.ok ? res.json() : {addresses:[]})
      .then(data => { if (!ctrl.signal.aborted) setSavedAddresses(data.addresses || []); })
      .catch(() => {});
    return () => ctrl.abort();
  }, [accountId]);

  const [smsUpdates,setSmsUpdates]=useState(false);
  const [whatsappUpdates,setWhatsappUpdates]=useState(false);
  const [contact, setContact] = useState({ email: '', phone: '' });
  const [address, setAddress] = useState({
    name: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
    country: 'India',
  });
  const [shipping, setShipping] = useState('STANDARD');
  const [payment, setPayment] = useState('RAZORPAY');
  const [gstinCustomer, setGstinCustomer] = useState('');
  const [wantGstInvoice, setWantGstInvoice] = useState(false);
  const submittingRef = useRef(false);
  const codAttempt = useRef<BrowserAttempt | null>(null);
  const [canCheckReceipt, setCanCheckReceipt] = useState(false);
  const [attemptConflict, setAttemptConflict] = useState(false);
  const checkReceipt = useCallback(async (signal?: AbortSignal) => {
    const attempt = codAttempt.current;
    if (!attempt) return false;
    const number = await recoverCodOrder(attempt, signal);
    if (!number || signal?.aborted || codAttempt.current?.key !== attempt.key) return false;
    if (bagIdentity(useCart.getState().items) === attempt.bag) clear();
    codAttempt.current = null;
    clearBrowserAttempt();
    router.replace(`/order-confirmation?order=${encodeURIComponent(number)}`);
    return true;
  }, [clear, router]);
  useEffect(() => {
    const stored = readBrowserAttempt();
    if (!stored) return;
    codAttempt.current = stored;
    setCanCheckReceipt(true);
    const ctrl = new AbortController();
    void checkReceipt(ctrl.signal).catch(() => {});
    return () => ctrl.abort();
  }, [checkReceipt]);
  const [quoteVersion, setQuoteVersion] = useState(0);
  const [quoteResult, setQuoteResult] = useState<{key:string; quote?:CheckoutQuote; error?:string} | null>(null);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [authChecking, setAuthChecking] = useState(true);

  // Guest verification is progressive: only required when /api/checkout says
  // production policy requires it. This keeps guest checkout friction low while
  // preserving the server-side OTP gate when enabled.
  const [guestOtpRequired, setGuestOtpRequired] = useState(false);
  const [guestOtpSent, setGuestOtpSent] = useState(false);
  const [guestOtpCode, setGuestOtpCode] = useState('');
  const [guestPhoneVerified, setGuestPhoneVerified] = useState(false);
  const [guestOtpBusy, setGuestOtpBusy] = useState(false);
  const [guestOtpMessage, setGuestOtpMessage] = useState('');

  useEffect(() => {
    const handler = () => {
      try {
        const id = sessionStorage.getItem('neejee_checkout_snapshot');
        if (!id) return;
        const blob = new Blob([JSON.stringify({ snapshotId: id, step })], {
          type: 'application/json',
        });
        navigator.sendBeacon('/api/checkout/abandon', blob);
      } catch {}
    };

    window.addEventListener('beforeunload', handler);
    window.addEventListener('pagehide', handler);

    return () => {
      window.removeEventListener('beforeunload', handler);
      window.removeEventListener('pagehide', handler);
    };
  }, [step]);

  // Account is optional. Logged-in customers get profile/loyalty benefits;
  // unauthenticated customers continue as guests instead of being redirected.
  useEffect(() => {
    let active = true;

    fetch('/api/me', { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        if (d?.email) {
          setMe(d);
          setContact({ email: d.email, phone: d.phone || '' });
          if (d.name) setAddress((a) => ({ ...a, name: d.name }));
        } else {
          setMe(null);
        }
        setAuthChecking(false);
      })
      .catch(() => {
        if (!active) return;
        setMe(null);
        setAuthChecking(false);
      });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (authChecking || !recoverId) return;

    let active = true;
    setRecovering(true);
    setError('');

    fetch(`/api/checkout/recover/${recoverId}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!active) return;

        if (d?.recovered) {
          if (d?.orderNumber) {
            router.replace(`/order-confirmation?order=${encodeURIComponent(d.orderNumber)}`);
          } else {
            router.replace('/account');
          }
          return;
        }

        if (!r.ok || !d?.cart) {
          setError(d?.message || d?.error || 'This saved bag is no longer available.');
          setRecovering(false);
          return;
        }

        const cart = d.cart;

        replaceCart(
          (cart.items || []).map((i: any) => ({
            productId: i.productId,
            variantId: i.variantId || null,
            variantLabel: i.variantLabel || null,
            quantity: i.quantity || 1,
            price: i.price || 0,
            name: i.name || 'Item',
          }))
        );

        setContact({
          email: cart.contact?.email || cart.email || '',
          phone: cart.contact?.phone || cart.phone || '',
        });

        setAddress({
          name: cart.address?.name || cart.customerName || '',
          line1: cart.address?.line1 || '',
          line2: cart.address?.line2 || '',
          city: cart.address?.city || '',
          state: cart.address?.state || '',
          pincode: cart.address?.pincode || '',
          country: cart.address?.country || 'India',
        });

        setGiftWrap(!!cart.giftWrap);
        setPersonalNote(cart.personalNote || '');

        if (cart.gstinCustomer) {
          setWantGstInvoice(true);
          setGstinCustomer(cart.gstinCustomer);
        } else {
          setWantGstInvoice(false);
          setGstinCustomer('');
        }

        if (
          cart.discountCode &&
          typeof cart.discountPaise === 'number' &&
          cart.discountPaise >= 0
        ) {
          applyCoupon(cart.discountCode, cart.discountPaise);
        } else {
          removeCoupon();
        }

        setPayment(cart.paymentMethodPicked === 'COD' ? 'COD' : 'RAZORPAY');

        const hasAddress =
          !!cart.address?.line1 &&
          !!cart.address?.city &&
          !!cart.address?.state &&
          !!cart.address?.pincode;

        setStep(hasAddress ? 'SHIPPING' : 'ADDRESS');

        try {
          sessionStorage.setItem('neejee_checkout_snapshot', recoverId);
        } catch {}

        setRecovering(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Unable to load saved bag.');
        setRecovering(false);
      });

    return () => { active = false; };
  }, [
    authChecking,
    recoverId,
    router,
    replaceCart,
    setGiftWrap,
    setPersonalNote,
    applyCoupon,
    removeCoupon,
  ]);

  const quoteBody = items.length && /^\d{6}$/.test(address.pincode) && address.state.trim() && !authChecking && !recovering
    ? JSON.stringify({items:items.map(({productId,variantId,quantity}) => ({productId,variantId,quantity})),
      address:{state:address.state.trim(),pincode:address.pincode},shipping,giftWrap,couponCode,pointsToRedeem:me ? pointsToRedeem : 0})
    : '';
  const quoteKey = JSON.stringify([quoteBody, me?.id || '', quoteVersion]);
  const quote = quoteResult?.key === quoteKey ? quoteResult.quote : undefined;
  const quoteError = quoteResult?.key === quoteKey ? quoteResult.error : undefined;
  const loyaltyPreview = quote?.loyalty;
  useEffect(() => {
    if (!quoteBody) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/checkout/quote', {method:'POST',credentials:'include',cache:'no-store',
          signal:controller.signal,headers:{'Content-Type':'application/json'},body:quoteBody});
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to calculate delivery.');
        if (!controller.signal.aborted) setQuoteResult({key:quoteKey,quote:data});
      } catch (e) {
        if (!controller.signal.aborted) setQuoteResult({key:quoteKey,error:e instanceof Error ? e.message : 'Unable to calculate delivery.'});
      }
    }, 200);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [quoteBody,quoteKey]);

  if (authChecking || recovering) {
    return (
      <>
        <Header shop/>
        <div className="max-w-2xl mx-auto py-32 px-6 text-center">
          <p className="font-italic italic text-mitti">
            {recovering ? 'Reopening your saved bag…' : 'Loading your bag…'}
          </p>
        </div>
        <Footer />
      </>
    );
  }

  if (recoverId && items.length === 0) {
    return (
      <>
        <Header shop/>
        <div className="max-w-2xl mx-auto py-20 px-6 text-center">
          <h1 className="font-display text-3xl text-kohl">This saved bag is no longer available.</h1>
          {error && <p className="mt-4 font-ui text-sm text-mitti">{error}</p>}
          <Link href="/" className="btn-primary mt-6 inline-block">BROWSE THE SHOP</Link>
        </div>
        <Footer />
      </>
    );
  }

  if (items.length === 0) {
    return (
      <>
        <Header shop/>
        <div className="max-w-2xl mx-auto py-20 px-6 text-center">
          <h1 className="font-display text-3xl text-kohl">Your bag is empty.</h1>
          <Link href="/" className="btn-primary mt-6 inline-block">BROWSE THE SHOP</Link>
        </div>
        <Footer />
      </>
    );
  }

  const sub = quote?.subtotal ?? itemsSubtotal();
  const wrap = quote?.wrap ?? giftWrapPaise();
  const pointsValuePaise = quote?.pointsValuePaise || 0;
  const grand = quote?.total;
  const stepIdx = STEPS.indexOf(step);

  const updateGuestPhone = (phone: string) => {
    setContact({ ...contact, phone });
    if (!me) {
      setGuestPhoneVerified(false);
      setGuestOtpSent(false);
      setGuestOtpCode('');
      setGuestOtpMessage('');
    }
  };

  const validateAddress = () => {
    if (!contact.email || !contact.phone) {
      setError('Email and phone are required');
      return false;
    }
    if (!/^\S+@\S+\.\S+$/.test(contact.email.trim())) {
      setError('Please enter a valid email address');
      return false;
    }
    if (!address.name || !address.line1 || !address.city || !address.state || !address.pincode) {
      setError('Please fill all address fields');
      return false;
    }
    if (!/^\d{6}$/.test(address.pincode)) {
      setError('Pincode must be 6 digits');
      return false;
    }
    setError('');
    return true;
  };

  const requestGuestOtp = async () => {
    if (!contact.phone) {
      setGuestOtpMessage('Enter your mobile number first.');
      return;
    }
    setGuestOtpBusy(true);
    setGuestOtpMessage('');
    try {
      const response = await fetch('/api/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: contact.phone, purpose: 'checkout_guest' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to send OTP');
      setGuestOtpSent(true);
      setGuestOtpMessage('OTP sent to your mobile number.');
    } catch (e: any) {
      setGuestOtpMessage(e.message || 'Unable to send OTP right now.');
    } finally {
      setGuestOtpBusy(false);
    }
  };

  const verifyGuestOtp = async () => {
    if (!guestOtpCode) return;
    setGuestOtpBusy(true);
    setGuestOtpMessage('');
    try {
      const response = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: contact.phone,
          code: guestOtpCode,
          purpose: 'checkout_guest',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.phoneVerified) throw new Error(data.error || 'Unable to verify OTP');
      setGuestPhoneVerified(true);
      setGuestOtpMessage('Mobile number verified.');
    } catch (e: any) {
      setGuestPhoneVerified(false);
      setGuestOtpMessage(e.message || 'Unable to verify OTP.');
    } finally {
      setGuestOtpBusy(false);
    }
  };

  const placeOrder = async () => {
    if (submittingRef.current || !quote || (payment === 'COD' && !quote.codAvailable)) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError('');

    try {
      if (payment === 'COD' && !codAttempt.current) {
        codAttempt.current = readBrowserAttempt() || newBrowserAttempt(bagIdentity(items));
      }
      const res = await fetch('/api/checkout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(payment === 'COD' && codAttempt.current ? { 'Idempotency-Key': codAttempt.current.key } : {}) },
        body: JSON.stringify({
          items: items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
            price: i.product.sellingPrice,
          })),
          contact:{...contact,smsUpdates,whatsappUpdates},
          address,
          shipping,
          expectedTotal: quote.total,
          payment,
          giftWrap,
          personalNote,
          couponCode,
          gstinCustomer: wantGstInvoice ? gstinCustomer : null,
          utm: readUtm() || undefined,
          pointsToRedeem: me ? pointsToRedeem : 0,
          phoneVerified: !!me || guestPhoneVerified,
        }),
      });

      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (d.code === 'COD_ATTEMPT_CONFLICT') setAttemptConflict(true);
        if (d.code === 'QUOTE_CHANGED') setQuoteVersion(v => v + 1);
        if (!me && (d.code === 'OTP_REQUIRED' || d.code === 'OTP_EXPIRED')) {
          setGuestOtpRequired(true);
          setGuestPhoneVerified(false);
          setGuestOtpSent(false);
          setGuestOtpCode('');
          setGuestOtpMessage(
            d.code === 'OTP_EXPIRED'
              ? 'Your verification expired. Request a fresh OTP to continue.'
              : 'Verify your mobile number to continue as guest.'
          );
          submittingRef.current = false;
          setSubmitting(false);
          return;
        }
        throw new Error(d.error || 'Order failed');
      }

      if (payment === 'COD') {
        if (!d.orderNumber) throw new Error('We could not confirm the order. Check the earlier submission before trying again.');
        clearBrowserAttempt();
        codAttempt.current = null;
        clear();
        router.push(`/order-confirmation?order=${encodeURIComponent(d.orderNumber)}`);
      } else {
        if (d.snapshotId) {
          try { sessionStorage.setItem('neejee_checkout_snapshot', d.snapshotId); } catch {}
        }
        router.push(`/payment?snapshot=${encodeURIComponent(d.snapshotId)}`);
      }
    } catch (e: any) {
      if (payment === 'COD' && codAttempt.current) {
        setCanCheckReceipt(true);
        try { if (await checkReceipt()) return; } catch { /* The same key is retained for retry. */ }
      }
      submittingRef.current = false;
      setError(e.message || 'Unable to place order');
      setSubmitting(false);
    }
  };

  return (
    <>
      <Header shop/>
      <section className="max-w-6xl mx-auto px-6 lg:px-12 py-10">
        <HouseHeading title="Delivery and payment" stage="Checkout"/>
        <div className="madder-divider mt-4"></div>

        {!me && !recoverId && (
          <div className="mt-6 bg-beige/60 border border-mitti/20 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="font-display text-lg text-kohl">Continue as guest.</p>
              <p className="font-ui text-xs text-mitti mt-1">No account required. Sign in only if you want saved addresses, looks, returns history and loyalty benefits.</p>
            </div>
            <Link href="/login?next=%2Fcheckout" className="btn-outline text-xs whitespace-nowrap">SIGN IN</Link>
          </div>
        )}

        {recoverId && (
          <div className="mt-6 bg-beige p-4 border border-mitti/20">
            <p className="font-display text-lg text-kohl">Your saved bag is back.</p>
            <p className="font-ui text-sm text-mitti mt-1">We restored your saved items and details. Review and continue whenever you’re ready.</p>
          </div>
        )}

        <div className="mt-8 flex items-center gap-3 font-ui text-xs tracking-widest">
          {STEPS.map((s, i) => (
            <div key={s} className="flex items-center gap-3">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center ${
                i < stepIdx ? 'bg-neem text-ivory' : i === stepIdx ? 'bg-kohl text-ivory' : 'bg-beige text-mitti'
              }`}>
                {i < stepIdx ? <Check className="w-3 h-3" /> : i + 1}
              </div>
              <button type="button" disabled={i >= stepIdx} onClick={()=>setStep(s)} aria-current={i===stepIdx ? "step" : undefined} className={i === stepIdx ? 'text-kohl' : 'text-mitti'}>{s}</button>
              {i < STEPS.length - 1 && <span className="text-mitti">·</span>}
            </div>
          ))}
        </div>

        {error && <p className="mt-6 font-ui text-sm text-madder bg-madder/10 p-3">{error}</p>}
        {canCheckReceipt && <div className="mt-3 flex gap-3 items-center flex-wrap">
          <button type="button" className="btn-secondary" disabled={submitting} onClick={async () => {
            try { if (!await checkReceipt()) setError('No confirmed order was found for that submission. You can retry with the same details.'); }
            catch { setError('Unable to check your earlier order. Please try again.'); }
          }}>Check earlier COD order</button>
          {attemptConflict && <button type="button" className="btn-secondary" onClick={() => {
            clearBrowserAttempt(); codAttempt.current = null; setAttemptConflict(false); setCanCheckReceipt(false); setError('');
          }}>Start a separate order</button>}
        </div>}

        <div className="grid lg:grid-cols-[1fr_400px] gap-10 mt-10">
          <div className="space-y-6">
            {step === 'ADDRESS' && (
              <div className="bg-beige p-6">
                <p className="label text-madder mb-4">CONTACT</p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Input
                    label="Email *"
                    value={contact.email}
                    onChange={(v: string) => setContact({ ...contact, email: v })}
                    type="email"
                  />
                  <Input
                    label="Phone *"
                    value={contact.phone}
                    onChange={updateGuestPhone}
                    placeholder="+91 ..."
                  />
                </div>

                <p className="mt-3 font-ui text-sm">Your confirmation and invoice will go to the email above.</p>
                <div className="mt-3 space-y-2 text-sm">
                  <label className="flex gap-2"><input type="checkbox" checked={smsUpdates} onChange={e=>setSmsUpdates(e.target.checked)}/>Send my order confirmation by SMS</label>
                  <label className="flex gap-2"><input type="checkbox" checked={whatsappUpdates} onChange={e=>setWhatsappUpdates(e.target.checked)}/>Send my order confirmation on WhatsApp</label>
                </div>
                <p className="label text-madder mt-8 mb-4">SHIPPING ADDRESS</p>
                {savedAddresses.length > 0 && <label className="block mb-4">Use a saved address
                  <select className="block w-full border p-2 mt-1" value="" onChange={e => {
                    const selected = savedAddresses.find(item => item.id === e.target.value);
                    if (!selected) return;
                    const {name,line1,line2,city,state,pincode,phone} = selected;
                    setAddress({name,line1,line2:line2 || '',city,state,pincode,country:'India'});
                    setContact(current => ({...current,phone}));
                  }}>
                    <option value="">Choose an address</option>
                    {savedAddresses.map(item => <option key={item.id} value={item.id}>{item.name} · {item.line1}, {item.city} {item.pincode}</option>)}
                  </select>
                </label>}
                <Input label="Full Name *" value={address.name} onChange={(v: string) => setAddress({ ...address, name: v })} />
                <Input label="Address Line 1 *" value={address.line1} onChange={(v: string) => setAddress({ ...address, line1: v })} placeholder="Flat / House / Building" />
                <Input label="Address Line 2" value={address.line2} onChange={(v: string) => setAddress({ ...address, line2: v })} placeholder="Street / Area / Landmark" />
                <div className="grid sm:grid-cols-3 gap-3">
                  <Input label="City *" value={address.city} onChange={(v: string) => setAddress({ ...address, city: v })} />
                  <Input label="State *" value={address.state} onChange={(v: string) => setAddress({ ...address, state: v })} />
                  <Input
                    label="Pincode *"
                    value={address.pincode}
                    onChange={(v: string) => setAddress({ ...address, pincode: v.replace(/\D/g, '').slice(0, 6) })}
                    inputMode="numeric"
                  />
                </div>

                <label className="flex items-start gap-2 mt-6 cursor-pointer">
                  <input type="checkbox" checked={wantGstInvoice} onChange={(e) => setWantGstInvoice(e.target.checked)} className="mt-1" />
                  <span className="font-ui text-sm text-kohl">I need a GST invoice (for business purchases)</span>
                </label>

                {wantGstInvoice && (
                  <Input label="GSTIN" value={gstinCustomer} onChange={(v: string) => setGstinCustomer(v.toUpperCase())} placeholder="27AAACN1234A1Z5" mono />
                )}

                <div className="mt-8 flex justify-end">
                  <button
                    onClick={() => {
                      if (validateAddress()) {
                        fetch('/api/cart/snapshot', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            email: contact.email,
                            subtotal: itemsSubtotal(),
                            items: items.map((i) => ({
                              name: i.product.name,
                              productId: i.productId,
                              variantId: i.variantId,
                              variantLabel: i.variantLabel,
                              quantity: i.quantity,
                              price: i.product.sellingPrice,
                              slug: i.product.slug,
                              images: i.product.images || [],
                            })),
                            contact,
                            address,
                            paymentMethodPicked: payment,
                            step: 'address',
                          }),
                        }).catch(() => {});
                        setStep('SHIPPING');
                      }
                    }}
                    className="btn-primary"
                  >
                    CONTINUE TO SHIPPING →
                  </button>
                </div>
              </div>
            )}

            {step === 'SHIPPING' && (
              <div className="bg-beige p-6">
                <p className="label text-madder mb-4">SHIPPING METHOD</p>
                <div className="space-y-3">
                  <ShippingOption value="STANDARD" current={shipping} onSelect={setShipping} label="Standard" sub="4-7 business days" price={quote?.rates.STANDARD} />
                  <ShippingOption value="EXPRESS" current={shipping} onSelect={setShipping} label="Express" sub="2-3 business days · India only" price={quote?.rates.EXPRESS} />
                </div>
                <div className="mt-8 flex justify-between">
                  <button onClick={() => setStep('ADDRESS')} className="font-ui text-xs tracking-widest text-mitti hover:text-madder">← BACK</button>
                  <button onClick={() => setStep('PAYMENT')} disabled={!quote} className="btn-primary disabled:opacity-50">CONTINUE TO PAYMENT →</button>
                </div>
              </div>
            )}

            {step === 'PAYMENT' && (
              <div className="bg-beige p-6">
                <p className="label text-madder mb-4">PAYMENT METHOD</p>
                <div className="space-y-3">
                  <PaymentOption value="RAZORPAY" current={payment} onSelect={setPayment} label="UPI / Card / Net Banking / Wallet" sub="Secured by Razorpay" />
                  <PaymentOption value="COD" current={payment} onSelect={setPayment} label="Cash on Delivery" sub="Available for eligible orders up to ₹25,000" disabled={!quote?.codAvailable} />
                </div>

                {!me && guestOtpRequired && (
                  <div className="mt-6 bg-ivory border border-madder/30 p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-display text-lg text-kohl">Verify your mobile.</p>
                        <p className="font-ui text-xs text-mitti mt-1">A one-time code protects guest orders without creating an account.</p>
                      </div>
                      {guestPhoneVerified && <Check className="w-5 h-5 text-neem" />}
                    </div>

                    {!guestPhoneVerified && (
                      <>
                        {!guestOtpSent ? (
                          <button type="button" onClick={requestGuestOtp} disabled={guestOtpBusy} className="btn-outline mt-4 text-xs disabled:opacity-50">
                            {guestOtpBusy ? 'SENDING…' : 'SEND OTP'}
                          </button>
                        ) : (
                          <div className="mt-4 flex flex-col sm:flex-row gap-2">
                            <input
                              value={guestOtpCode}
                              onChange={(e) => setGuestOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                              inputMode="numeric"
                              placeholder="Enter OTP"
                              className="flex-1 p-3 bg-beige/30 border border-mitti/20 font-mono text-sm focus:outline-none focus:border-madder"
                            />
                            <button type="button" onClick={verifyGuestOtp} disabled={guestOtpBusy || guestOtpCode.length < 4} className="btn-primary text-xs disabled:opacity-50">
                              {guestOtpBusy ? 'VERIFYING…' : 'VERIFY & CONTINUE'}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    {guestOtpMessage && <p className={`font-ui text-xs mt-3 ${guestPhoneVerified ? 'text-neem' : 'text-mitti'}`}>{guestOtpMessage}</p>}
                  </div>
                )}

                <div className="mt-6 bg-ivory p-4 flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-madder flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-display text-sm">Secure, verified commerce</p>
                    <p className="font-italic italic text-mitti text-xs mt-1">Payment and final product availability are validated on the server before the order is confirmed.</p>
                  </div>
                </div>

                <div className="mt-8 flex justify-between items-center">
                  <button onClick={() => setStep('SHIPPING')} className="font-ui text-xs tracking-widest text-mitti hover:text-madder">← BACK</button>
                  <button
                    onClick={placeOrder}
                    disabled={submitting || !quote || (payment === 'COD' && !quote.codAvailable) || (!me && guestOtpRequired && !guestPhoneVerified)}
                    className="btn-primary disabled:opacity-50"
                  >
                    {submitting ? 'PLACING...' : grand === undefined ? 'PLACE ORDER' : `PLACE ORDER · ${formatINR(grand)}`}
                  </button>
                </div>
              </div>
            )}
          </div>

          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="nj-order-summary p-6">
              <p className="label text-madder mb-4">ORDER ({items.length})</p>

              <div className="space-y-4 max-h-72 overflow-y-auto pr-2">
                {items.map((i,index) => (
                  <div key={`${i.productId}-${i.variantId || ''}`} className="flex gap-3">
                    <div className="w-14 h-16 bg-ivory overflow-hidden flex-shrink-0">
                      {i.product.images?.[0] && (
                        <Image src={i.product.images[0]} alt={i.product.name} width={56} height={64} className="w-full h-full object-cover" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-display text-sm truncate">{i.product.name}</p>
                      {i.variantLabel && <p className="font-ui text-[10px] text-mitti">{i.variantLabel}</p>}
                      <p className="font-ui text-xs text-mitti mt-1">Qty {i.quantity} · {formatINR(quote?.lineTotals[index] ?? i.product.sellingPrice * i.quantity)}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-mitti/20 mt-4 pt-4 space-y-2 font-ui text-sm">
                <Row label="Subtotal" value={formatINR(sub)} />
                {wrap > 0 && <Row label="Gift wrap" value={formatINR(wrap)} />}
                {couponCode && quote && quote.discountPaise > 0 && <Row label={`Coupon · ${couponCode}`} value={`- ${formatINR(quote.discountPaise)}`} color="text-neem" />}
                <Row label="Shipping" value={quote ? (quote.shippingPaise === 0 ? 'Free' : formatINR(quote.shippingPaise)) : (quoteError ? 'Unavailable' : quoteBody ? 'Calculating…' : 'Enter your delivery address')} />
                <Row label="GST" value="Inclusive" small />
                {quote && quote.pointsRedeemed > 0 && <Row label={`${quote.pointsRedeemed.toLocaleString('en-IN')} points applied`} value={`- ${formatINR(pointsValuePaise)}`} color="text-madder" />}
              </div>

              {quoteError && <div role="alert" className="mt-4 text-sm text-madder">
                <p>{quoteError}</p><button type="button" onClick={() => setQuoteVersion(v => v + 1)}>Retry quote</button>
                {couponCode && <button type="button" className="ml-4" onClick={removeCoupon}>Remove coupon</button>}
                <Link href="/cart" className="ml-4">Review bag</Link>
              </div>}
              {loyaltyPreview && (
                <div className="mt-4 bg-banarasi/10 border border-banarasi/40 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="label text-madder">YOUR POINTS</p>
                    <p className="text-xs text-mitti">{loyaltyPreview.balance.toLocaleString('en-IN')} available</p>
                  </div>

                  {pointsToRedeem > 0 ? (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-kohl">{(quote?.pointsRedeemed || 0).toLocaleString('en-IN')} pts → {formatINR(pointsValuePaise)} off</span>
                      <button onClick={() => setPointsToRedeem(0)} className="text-madder text-xs tracking-widest">REMOVE</button>
                    </div>
                  ) : (
                    <button onClick={() => setPointsToRedeem(loyaltyPreview.maxUsable)} className="w-full text-xs tracking-widest bg-kohl text-ivory py-2 hover:bg-kohl/90">
                      APPLY {loyaltyPreview.maxUsable.toLocaleString('en-IN')} POINTS → {formatINR(loyaltyPreview.maxPaiseValue)} OFF
                    </button>
                  )}
                </div>
              )}

              <div className="border-t border-mitti/20 mt-4 pt-4 flex items-baseline justify-between">
                <span className="font-display text-lg">Total</span>
                <span className="font-display text-2xl">{grand === undefined ? 'Pending delivery quote' : formatINR(grand)}</span>
              </div>
            </div>
          </aside>
        </div>
      </section>
      <Footer />
    </>
  );
}

export default function CheckoutPage() {
  const ready=useClientReady();
  if(!ready)return <p role="status">Opening checkout…</p>;
  if(reviewCart)return <CollectionCheckout/>;
  return (
    <Suspense
      fallback={
        <>
          <Header shop/>
          <div className="max-w-2xl mx-auto py-32 px-6 text-center">
            <p className="font-italic italic text-mitti">Loading checkout…</p>
          </div>
          <Footer />
        </>
      }
    >
      <CheckoutInner />
    </Suspense>
  );
}

function Input({ label, value, onChange, type = 'text', placeholder, inputMode, mono }: any) {
  const inputId=useId();
  return (
    <div className="mb-3">
      <label htmlFor={inputId} className="label text-mitti block mb-1">{label}</label>
      <input
        id={inputId}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        className={`w-full p-3 bg-ivory border border-mitti/20 font-ui text-sm focus:outline-none focus:border-madder ${mono ? 'font-mono' : ''}`}
      />
    </div>
  );
}

function ShippingOption({ value, current, onSelect, label, sub, price }: any) {
  return (
    <label className={`flex items-center justify-between p-4 cursor-pointer border ${current === value ? 'border-madder bg-ivory' : 'border-mitti/20 bg-beige'}`}>
      <div className="flex items-center gap-3">
        <input type="radio" checked={current === value} onChange={() => onSelect(value)} />
        <div>
          <p className="font-display text-base">{label}</p>
          <p className="font-italic italic text-mitti text-xs">{sub}</p>
        </div>
      </div>
      <span className="font-ui text-sm">{price == null ? 'Pending quote' : price === 0 ? 'Free' : formatINR(price)}</span>
    </label>
  );
}

function PaymentOption({ value, current, onSelect, label, sub, disabled }: any) {
  return (
    <label className={`flex items-center gap-3 p-4 cursor-pointer border ${disabled ? 'opacity-40 cursor-not-allowed' : ''} ${current === value ? 'border-madder bg-ivory' : 'border-mitti/20 bg-beige'}`}>
      <input type="radio" checked={current === value} onChange={() => !disabled && onSelect(value)} disabled={disabled} />
      <div>
        <p className="font-display text-base">{label}</p>
        <p className="font-italic italic text-mitti text-xs">{sub}</p>
      </div>
    </label>
  );
}

function Row({ label, value, color, small }: any) {
  return (
    <div className="flex items-baseline justify-between">
      <span className={small ? 'text-xs text-mitti' : 'text-kohl'}>{label}</span>
      <span className={`${color || 'text-kohl'} ${small ? 'text-xs' : ''}`}>{value}</span>
    </div>
  );
}

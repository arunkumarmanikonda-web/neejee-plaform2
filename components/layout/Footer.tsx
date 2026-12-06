'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CurrencySwitcher } from '@/components/i18n/CurrencySwitcher';
import { Instagram } from 'lucide-react';
import { houseNavigation, editHref } from '@/lib/shop-edits';
import { NewsletterForm } from '@/components/ui/NewsletterForm';
import { NeejeeLogo } from '@/components/brand/Logo';

interface PublicContact {
  email: string;
  phone: string;
  whatsappUrl: string;
  telUrl: string;
  mailUrl: string;
  brandName: string;
  socialInstagram?: string;
}



const FALLBACK_CONTACT: PublicContact = {
  email: 'hello@neejee.com',
  phone: '',
  whatsappUrl: '',
  telUrl: '',
  mailUrl: 'mailto:hello@neejee.com',
  brandName: 'NEEJEE',
  socialInstagram: '',
};

export function Footer() {
  const [contact, setContact] = useState<PublicContact>(FALLBACK_CONTACT);

  const footer = useRef<HTMLElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let observer:IntersectionObserver | undefined;
    const readContact = async () => {
      observer?.disconnect();
      try {
        const response=await fetch('/api/public/site-config?fields=contact',{signal:controller.signal});
        if (!response.ok) return;
        const data=await response.json();
        if (!controller.signal.aborted && data.contact) setContact({...FALLBACK_CONTACT,...data.contact});
      } catch {}
    };
    if (footer.current && 'IntersectionObserver' in window) {
      observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting) void readContact();},{rootMargin:'600px'});
      observer.observe(footer.current);
    } else void readContact();
    return () => {observer?.disconnect();controller.abort();};
  }, []);

  const year = new Date().getFullYear();

  return (
    <footer ref={footer} className="bg-kohl text-ivory mt-24">
      <div className="max-w-8xl mx-auto px-6 lg:px-12 py-16 grid lg:grid-cols-5 gap-12">
        <div className="lg:col-span-2">
          <NeejeeLogo size="lg" variant="ivory" showTagline />
          <div className="madder-divider mt-6"></div>
          <p className="font-body text-sm text-beige/80 mt-6 max-w-xs leading-relaxed">
            Neejee means personal. The thread that runs through this house is Nidhi’s love of Indian cloth, objects and the hands that make them.
          </p>
          <p className="font-italic italic text-beige/70 mt-4 text-sm">Nidhi Chauhan, Founder</p>

          <div className="mt-8">
            <p className="label text-madder mb-3">LETTERS FROM NEEJEE</p>
            <p className="font-italic italic text-beige/70 text-sm mb-3">Nidhi’s picks, craft stories and early access.</p>
            <NewsletterForm darkMode source="footer" />
          </div>
        </div>

        <div>
          <div className="label text-madder mb-4">SHOP</div>
          <ul className="space-y-2 font-ui text-xs text-beige/80">
            <li><Link href="/products" className="hover:text-ivory">Shop all pieces</Link></li>
            {houseNavigation.map(c => (
              <li key={c.slug}><Link href={editHref(c.slug)} className="hover:text-ivory">{c.name}</Link></li>
            ))}
            <li><Link href="/looks" className="hover:text-ivory">Saree styling ideas</Link></li>
            <li><Link href="/counter" className="hover:text-ivory">Compare sarees</Link></li>
            <li className="pt-2 border-t border-mitti/20 mt-2"><Link href="/ai/mirror" className="hover:text-ivory text-madder">Try on with Aaina</Link></li>
            <li><Link href="/ai/imagine" className="hover:text-ivory">See décor in my room</Link></li>
            <li><Link href="/ai/gift" className="hover:text-ivory text-madder">Find a gift</Link></li>
          </ul>
        </div>

        <div>
          <div className="label text-madder mb-4">ABOUT</div>
          <ul className="space-y-2 font-ui text-xs text-beige/80">
            <li><Link href="/about" className="hover:text-ivory">Our story</Link></li>
            <li><Link href="/journal" className="hover:text-ivory">The Journal</Link></li>
            <li><Link href="/about/select" className="hover:text-ivory">NEEJEE Select</Link></li>
            <li><Link href="/about/sustainability" className="hover:text-ivory">Sustainability</Link></li>
            <li><Link href="/sellers" className="hover:text-ivory">Sell with us</Link></li>
            <li><Link href="/vendor" className="hover:text-ivory">Vendor portal</Link></li>
            <li><Link href="/seller" className="hover:text-ivory">Seller studio</Link></li>
          </ul>
        </div>

        <div>
          <div className="label text-madder mb-4">SUPPORT</div>
          <ul className="space-y-2 font-ui text-xs text-beige/80">
            <li><Link href="/help/install" className="hover:text-ivory">Neejee on your phone</Link></li>
            <li><Link href="/help/shipping" className="hover:text-ivory">Shipping</Link></li>
            <li><Link href="/help/returns" className="hover:text-ivory">Returns</Link></li>
            <li><Link href="/help/track" className="hover:text-ivory">Track Order</Link></li>
            <li><Link href="/help/faq" className="hover:text-ivory">FAQ</Link></li>
            <li><Link href="/help/contact" className="hover:text-ivory">Contact</Link></li>
            {contact.whatsappUrl && (
              <li><a href={contact.whatsappUrl} className="hover:text-ivory" target="_blank" rel="noopener noreferrer">WhatsApp Support</a></li>
            )}
            {contact.mailUrl && contact.email && (
              <li className="pt-2 border-t border-mitti/20 mt-2 text-beige/60">
                <a href={contact.mailUrl} className="hover:text-ivory">{contact.email}</a>
              </li>
            )}
            {contact.telUrl && contact.phone && (
              <li className="text-beige/60">
                <a href={contact.telUrl} className="hover:text-ivory">{contact.phone}</a>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-mitti/30 py-6">
        <div className="max-w-8xl mx-auto px-6 lg:px-12 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="font-ui text-[10px] tracking-widest text-beige/60">
            © {year} {contact.brandName.toUpperCase()} · NEEJEE.COM · INDIA, PERSONALLY CHOSEN.
          </p>
          <div className="flex items-center gap-6 font-ui text-[10px] tracking-widest text-beige/60">
            <CurrencySwitcher compact />
            {contact.socialInstagram && (
              <a href={contact.socialInstagram} aria-label="Instagram" className="hover:text-ivory" target="_blank" rel="noopener noreferrer"><Instagram className="w-4 h-4" /></a>
            )}
            <Link href="/legal/privacy">PRIVACY</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

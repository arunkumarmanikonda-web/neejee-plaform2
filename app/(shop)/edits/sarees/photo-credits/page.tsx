import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { sareeVocabulary } from '@/lib/saree-vocabulary';
import credits from '@/lib/textile-atlas-credits.json';

export const metadata = {title: 'Saree style photo credits'};
export default function PhotoCredits() {
  return <><Header shop/><main className="max-w-3xl mx-auto px-6 py-12">
    <Link className="underline" href="/edits/sarees#saree-styles">Back to the saree textile guide</Link>
    <h1 className="font-display text-4xl mt-7 mb-3">Photo credits</h1>
    <p>These photographs have been cropped for the saree guide.</p>
    <ul className="mt-5 divide-y">{[...sareeVocabulary].sort((a,b) => a.name.localeCompare(b.name)).map(term => {
      const item = credits[term.id as keyof typeof credits];
      return <li key={term.id} className="py-3"><h2 className="font-display text-2xl">{term.name}</h2>
        <a className="underline" href={item.source}>{item.title}</a>{item.credit && ' · '+item.credit}{' · '}
        {item.licenseUrl ? <a className="underline" href={item.licenseUrl}>{item.license}</a> : item.license}
      </li>;
    })}</ul>
  </main><Footer/></>;
}

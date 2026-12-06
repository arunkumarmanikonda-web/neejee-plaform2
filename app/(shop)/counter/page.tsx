import Link from 'next/link';
import { isCollectionPreview } from '@/lib/collection-review-server';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { CounterStudio } from '@/components/counter/CounterStudio';
import { readCounter,type CounterCloth } from '@/lib/counter';
import { archiveCloths } from '@/lib/counter-archive';
import { getPublicContact } from '@/lib/public-contact';
import { getCounterStock } from '@/lib/counter-shop';

export const dynamic='force-dynamic';
export const metadata={title:'The saree counter | Neejee',description:'Bring a blouse colour, unfold two pieces and ask someone whose eye you trust.',alternates:{canonical:'/counter'}};
export default async function Page(props:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const searchParams = await props.searchParams;
  const q=new URLSearchParams();
  for(const key of ['c','one','two','mode','pick','start']){const v=searchParams[key];if(typeof v==='string')q.set(key,v);}
  const link=readCounter(q);
  const contact = await getPublicContact();
  let stock:CounterCloth[]=[],stockError=false;
  try {stock=await getCounterStock([link.one,link.two]);} catch {stockError=true;}
  const review = await isCollectionPreview();
  if (!review && stock.length < 2) return <><Header/><main className="mx-auto max-w-3xl px-6 py-16"><h1 className="font-display text-4xl">Compare sarees</h1><p className="my-4">{stockError ? 'The collection is temporarily unavailable.' : 'Compare colours and details when two pieces are available.'}</p><Link className="nj-text-link" href="/edits/sarees">Explore sarees</Link></main><Footer/></>;
  return <><Header/><CounterStudio contactEmail={contact.email} key={q.toString()} link={link} items={review ? [...stock,...archiveCloths] : stock} photoStart={q.get('start')==='photo'} stockError={stockError}/><Footer/></>;
}

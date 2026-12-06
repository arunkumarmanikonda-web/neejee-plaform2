import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { CatalogueGrid, ProductCard, type ProductCardData } from '@/components/product/ProductCard';
import { editLead, homeEditPieces } from '@/lib/shop-edit-catalog';
import { shopEdits } from '@/lib/shop-edits';
import { HomePrint, homeStudyIds } from '@/components/home/HomePrint';

import { SakhiInvitation } from './SakhiInvitation';
import { StockFeature } from './StockFeature';
import { HouseCampaign } from '@/components/home/HouseCampaign';
import { StudyShelf } from '@/components/shop/StudyShelf';
import { previewPricingEnabled } from '@/lib/shop-studies';
import { getPublicContact } from '@/lib/public-contact';
import { StudioDoors } from '@/components/home/StudioDoors';
import { studioHref } from '@/lib/studio';
import { HeroCarousel } from '@/components/home/HeroCarousel';
import { stockGroup } from '@/lib/catalog/ready-to-shop';
import { resolveMedia } from '@/lib/catalog/media-read';
import { buildPricing } from '@/lib/catalog/pricing-read';
import { isSoldOut } from '@/lib/fulfilment';
import { formatINR } from '@/lib/money';
import type { Prisma } from '@prisma/client';




function publicProductWhere(): Prisma.ProductWhereInput {
  return {
    status: 'ACTIVE',
    takedownAt: null,
    catalogueExclude: false,
    category: {active:true,hidden:false},
    OR: [
      { catalogueStockVisibility: { in: ['SHOW_ALL', 'SHOW_EXACT', 'HIDE_STOCK'] } },
      {
        AND: [
          { catalogueStockVisibility: { in: ['IN_STOCK_ONLY', 'LOW_STOCK_BADGE'] } },
          { variants: { some: { inventory: { gt: 0 } } } },
        ],
      },
    ],
  };
}

async function getHomeData() {
  try {
    const now = new Date();
    const publicWhere = publicProductWhere();

    // Batch independent reads in small groups within the production connection limit.
    const media = { variants: { select: { id: true, inventory: true, images: true, color:true } } } as const;
    const curated: Prisma.ProductWhereInput = { OR: [
      { cataloguePinHero: true }, { catalogueFeatured: true }, { catalogueEditorial: true },
      { badges: { hasSome: ["FOUNDER'S EDIT", 'FOUNDERS_EDIT'] } },
    ] };
    const [lead,edit,arrivals]=await Promise.all([
      prisma.product.findFirst({
      where: { AND: [
        publicWhere,
        stockGroup(true), {catalogueImageApproved:true},
        { OR: [
          { cataloguePreferredImage: { not: '' } }, { images: { isEmpty: false } },
          { variants: { some: { images: { isEmpty: false } } } },
        ] },
      ] },
      orderBy: [{ cataloguePinHero: 'desc' }, { catalogueFeatured: 'desc' }, { catalogueEditorial: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      include: {...media,category:{select:{path:true,slug:true}}},
    }),
      prisma.product.findMany({
      where: { AND: [publicWhere, curated] },
      orderBy: [
        { cataloguePinHero: 'desc' }, { catalogueFeatured: 'desc' },
        { catalogueEditorial: 'desc' }, { createdAt: 'desc' }, { id: 'asc' },
      ],
      take: 8,
      include: media,
    }),
      prisma.product.findMany({
      where: publicWhere,
      take: 12,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: media,
    })]);

    const [saree,suit]=await Promise.all([editLead(shopEdits[0]),editLead(shopEdits[1])]);

    const [heroBanner,founderNotePage,journalEntries]=await Promise.all([
      prisma.banner.findMany({
      where: {
        position: 'hero',
        active: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        ],
      },
      orderBy: { order: 'asc' },
      select: { id: true, title: true, subtitle: true, image: true, ctaText: true, ctaUrl: true },
    }).catch((e: any) => {
      console.warn('[home] Hero banner query failed:', e.message);
      return [];
    }),
      prisma.cmsPage.findUnique({
      where: { slug: 'home-founder-note' },
      select: { status: true, sections: true },
    }).catch((e: any) => {
      console.warn('[home] Founder note query failed:', e.message);
      return null;
    }),
      prisma.cmsPage.findMany({
      where: { pageType: 'journal', status: 'PUBLISHED' },
      orderBy: [{ featured: 'desc' }, { publishedAt: 'desc' }, { updatedAt: 'desc' }],
      take: 3,
      select: {
        id: true,
        slug: true,
        title: true,
        excerpt: true,
        coverImage: true,
        author: true,
        publishedAt: true,
        updatedAt: true,
      },
    }).catch((e: any) => {
      console.warn('[home] Journal query failed:', e.message);
      return [];
    })]);

    let founderNoteTitle: string | null = null;
    let founderNoteBody: string | null = null;
    let founderNoteAlign: 'left' | 'center' | 'justify' = 'center';
    let founderNoteAlignSet = false;

    if (founderNotePage && founderNotePage.status === 'PUBLISHED') {
      const sections = Array.isArray(founderNotePage.sections) ? founderNotePage.sections : [];
      for (const s of sections as any[]) {
        if (!s) continue;
        if (typeof s?.data?.title === 'string' && s.data.title.trim() && !founderNoteTitle) {
          founderNoteTitle = s.data.title.trim();
        }
        if (typeof s?.data?.body === 'string' && s.data.body.trim() && !founderNoteBody) {
          founderNoteBody = s.data.body.trim();
        }
        if (s?.data?.align && ['left', 'center', 'justify'].includes(s.data.align) && !founderNoteAlignSet) {
          founderNoteAlign = s.data.align as 'left' | 'center' | 'justify';
          founderNoteAlignSet = true;
        }
      }
    }

    type HomeProduct = (typeof arrivals)[number];
    const mapCard = (p: HomeProduct): ProductCardData => {
      const media = resolveMedia(p);
      const photos = [...new Set([media.approvedPrimaryImage, ...media.approvedGallery].filter((src): src is string => Boolean(src)))];
      return {
        id:p.id,slug:p.slug,name:p.name,shortName:p.shortName,poeticLine:p.poeticLine,
        technique:p.technique,state:p.state,colours:[...new Set(p.variants.flatMap(v=>v.color && v.inventory>0?[v.color]:[]))],
        material:p.material, craft:p.craft, region:p.region, mrp:p.mrp, sellingPrice: p.sellingPrice,
        salePrice: p.salePrice, saleStartsAt: p.saleStartsAt, saleEndsAt: p.saleEndsAt,
        images: photos,
        buyable: (!p.catalogueCtaMode || p.catalogueCtaMode === 'SHOP_NOW') && p.fulfilmentMode !== 'PREORDER' && !isSoldOut(p) && p.variants.some(v => v.inventory > 0),
        badges: p.badges, aiTryOnEligible: p.aiTryOnEligible && photos.length > 0,
        inventory: p.catalogueStockVisibility === 'SHOW_ALL'
          ? p.variants.reduce((sum, v) => sum + v.inventory, 0)
          : null,
      };
    };

    const picture = lead && resolveMedia(lead).approvedPrimaryImage;
    const spotlight = lead && picture ? {
      title: lead.name,
      name: lead.name,
      image: picture,
      gallery: [...new Set([picture,...resolveMedia(lead).approvedGallery])].slice(0,6),
      material: lead.material,
      roomHref: lead.aiRoomEligible ? studioHref('imagine',lead.slug) : null,
      mirrorHref: lead.aiTryOnEligible ? studioHref('mirror',lead.slug) : null,
      slug: lead.slug,
      subtitle: lead.poeticLine,
      origin: [lead.region, lead.state].filter((v,i,values)=>v && values.indexOf(v)===i).join(', '),
      price: formatINR(buildPricing(lead).effectivePrice),
      href: `/products/${encodeURIComponent(lead.slug)}`,
      curated: edit.some(p => p.id === lead.id),
    } : null;
    const founder = edit.filter(p => p.id !== (spotlight && lead?.id)).slice(0, 4).map(mapCard);
    const shown = new Set([spotlight && lead?.id, ...founder.map(p => p.id)]);
    return {
      spotlight, homeLead: Boolean(lead && (lead.category.path?.split('/')[0]==='home' || /^home($|-)/.test(lead.category.slug))), spotlightCard: spotlight && lead ? mapCard(lead) : null, founder, saree, suit,
      newArrivals: arrivals.filter(p => !shown.has(p.id)).slice(0, 4).map(mapCard),
      heroBanners: heroBanner,
      founderNoteTitle,
      founderNoteBody,
      founderNoteAlign,
      journalEntries,
    };
  } catch (e: any) {
    console.warn('[home] DB query failed:', e.message);
    return {
      spotlight: null, homeLead:false, spotlightCard: null,
      founder: [],
      newArrivals: [],
      saree:null, suit:null,
      heroBanners: [],
      founderNoteTitle: null,
      founderNoteBody: null,
      founderNoteAlign: 'center' as const,
      journalEntries: [],
    };
  }
}

export async function FashionStorefront({review=false}:{review?:boolean}) {
  const [data, fashion] = await Promise.all([getHomeData(), homeEditPieces(shopEdits[3]).catch(() => [])]);
  const moreFashion = fashion.filter(p=>p.slug!==data.saree?.slug && p.slug!==data.spotlight?.slug).slice(0,4) || [];
  const email=review ? (await getPublicContact()).email : '';
  return (
    <>
      <Header shop home={!review}/>
      <main className="house-front">
        {data.spotlightCard?.buyable && <StockFeature piece={data.spotlightCard} home={data.homeLead} roomHref={data.spotlight?.roomHref} mirrorHref={data.spotlight?.mirrorHref}/>}
        <SakhiInvitation/>
        {(review || data.saree?.cover) && (!data.spotlightCard?.buyable || data.saree?.slug!==data.spotlightCard.slug) && <HouseCampaign review={review} lead={data.saree} preview={previewPricingEnabled()} email={email}/>}
        {((review && !fashion.length) || moreFashion.length>0) && <div className="nj-market house-shelf" style={{paddingBottom:'1rem'}}>
          {fashion.length ? <section className="nj-shelf"><div className="nj-shelf-head"><h2>Sarees <em>&amp; suit sets</em></h2><Link className="nj-text-link" href="/edits/clothing">Shop the collection</Link></div><CatalogueGrid textiles products={moreFashion.map(p=>({...p,images:p.cover?[p.cover,...p.images.filter(i=>i!==p.cover)]:p.images}))}/></section> :
            <StudyShelf review={review} home ids={homeStudyIds} preview={previewPricingEnabled()} email={email}/>}
        </div>}
        {data.newArrivals.length > 0 && (
          <section className="bg-beige py-20">
            <div className="max-w-8xl mx-auto px-6 lg:px-12">
              <div className="flex items-baseline justify-between mb-10">
                <div>
                    <h2 className="font-display text-4xl text-kohl mt-2">Just arrived</h2>
                </div>
                <Link href="/products?sort=newest" className="font-ui text-xs tracking-widest text-madder">SHOP ALL PIECES</Link>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 lg:gap-8">
                {data.newArrivals.slice(0, 4).map((p) => <ProductCard key={p.id} product={p} />)}
              </div>
            </div>
          </section>
        )}

        <StudioDoors roomPiece={data.spotlight?.roomHref ? data.spotlight.slug : undefined} wearable={data.saree?.mirror ? data.saree.slug : data.suit?.mirror ? data.suit.slug : undefined}/>
        {(data.heroBanners.length>0) && <HeroCarousel banners={data.heroBanners} spotlight={null}/>}

        {data.founder.length > 0 && (
          <section className="max-w-8xl mx-auto px-6 lg:px-12 py-20">
            <div className="flex items-baseline justify-between mb-10">
              <div>
                <h2 className="font-display text-4xl lg:text-5xl text-kohl mt-2">Nidhi’s picks</h2>
              </div>
              <Link href="/products" className="font-ui text-xs tracking-widest text-madder">SHOP ALL PIECES</Link>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 lg:gap-8">
              {data.founder.slice(0, 4).map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          </section>
        )}


        <div className="house-letter">
          <figure><img src="/brand/journey-loom.webp" loading="lazy" alt="Coloured bobbins at a handloom in Varanasi"/><figcaption>Varanasi, 2011 · <a href="https://commons.wikimedia.org/wiki/File:Silk_Looms,_Varanasi.jpg">Dan Ruth</a> · <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a> · cropped</figcaption></figure>
          <div>
        {data.founderNoteBody ? (
          <section id="founder-letter" className="scroll-mt-24 bg-beige py-12 md:py-16">
            <div className="max-w-3xl mx-auto px-6">
              {data.founderNoteTitle && (
                <h2 className="font-display text-3xl md:text-4xl text-kohl mb-10 text-center">{data.founderNoteTitle}</h2>
              )}
              {(() => {
                const paragraphs = data.founderNoteBody.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
                let signature: string | null = null;
                const last = paragraphs[paragraphs.length - 1];
                if (last && last.length < 60 && !last.endsWith('.') && !last.includes('\n')) {
                  signature = last;
                  paragraphs.pop();
                }
                const alignClass = data.founderNoteAlign === 'justify' ? 'text-justify' : data.founderNoteAlign === 'left' ? 'text-left' : 'text-center';
                return (
                  <>
                    <div className={`font-body text-kohl/80 text-[15px] md:text-base leading-[1.85] space-y-5 ${alignClass}`} style={{ textAlign: data.founderNoteAlign || 'center' }}>
                      {paragraphs.slice(0, 1).map((p, i) => <p key={i}>{p}</p>)}
                      {paragraphs.length > 1 && (
                        <details>
                          <summary className="cursor-pointer text-madder">Read the full founder’s letter</summary>
                          <div className="space-y-5 mt-5">{paragraphs.slice(1).map((p, i) => <p key={i}>{p}</p>)}</div>
                        </details>
                      )}
                    </div>
                    {signature && (
                      <div className="mt-10 pt-6 border-t border-madder/20 flex justify-center">
                        <p className="font-display italic text-mitti text-lg">{signature}</p>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </section>
        ) : <section id="founder-letter" className="max-w-3xl scroll-mt-24 mx-auto px-6 py-12"><h2 className="font-display text-3xl">A letter from Nidhi</h2><p className="mt-3">In her letter, Nidhi remembers Ramji bhai and the fourteen days he spent weaving a saree in Banaras.</p><Link href="/about" className="nj-text-link">Read the founder’s story</Link></section>}


        </div></div>

        {data.journalEntries.length > 0 && (
          <section className="bg-beige py-20">
            <div className="max-w-8xl mx-auto px-6 lg:px-12">
              <div className="text-center mb-12">
                <p className="label text-madder">STORIES</p>
                <h2 className="font-display text-4xl text-kohl mt-2">From the Journal</h2>
              </div>
              <div className="grid md:grid-cols-3 gap-6 lg:gap-8">
                {data.journalEntries.map((entry) => (
                  <Link key={entry.id} href={`/journal/${entry.slug}`} className="group">
                    <div className="aspect-[4/3] bg-ivory overflow-hidden">
                      {entry.coverImage ? (
                        // CMS media providers are not guaranteed to exist in next/image remotePatterns.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={entry.coverImage} alt={entry.title} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                      ) : (
                        <div className="w-full h-full bg-ivory" />
                      )}
                    </div>
                    <h3 className="font-display text-xl text-kohl mt-4 group-hover:text-madder transition-colors">{entry.title}</h3>
                    {entry.excerpt && <p className="font-italic italic text-mitti text-sm mt-2">{entry.excerpt}</p>}
                    <p className="font-ui text-xs tracking-widest text-madder mt-3">READ →</p>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        <nav aria-label="Delivery and returns" className="max-w-8xl mx-auto px-6 lg:px-12 py-6 border-b border-mitti/20 flex flex-wrap gap-x-8 gap-y-3 font-ui text-sm">
          <Link className="nj-text-link" href="/help/shipping">Shipping and delivery</Link>
          <Link className="nj-text-link" href="/help/returns">Returns by product</Link>
          <Link className="nj-text-link" href="/help/track">Track your order</Link>
        </nav>
        <HomePrint lead={data.saree} fashion={review && !fashion.length ? null : moreFashion}
          curated={data.spotlightCard ? [data.spotlightCard, ...data.founder] : data.founder}
          arrivals={data.newArrivals} founderNote={data.founderNoteBody} preview={review}/>
      </main>
      <Footer />
    </>
  );
}

import { changeCraftOption, CraftOptionError } from '@/lib/catalog/craft-options';
import { revalidatePath } from 'next/cache';
import { productSlug } from '@/lib/catalog/product-slug';
import { galleryFamily, gallerySize, readDirection, readFeaturePhotos, type FeaturePhoto } from '@/lib/ai-photo-studio/gallery-plan';
import { intakeCategories } from '@/lib/catalog/intake-categories';
import { draftFromOriginals, IntakeError } from '@/lib/catalog/raw-product-draft';
import { bannerJobId, draftBannerId, rawBriefSlug, restoredDraftId, creationProductId, intakeJobId, intakeReferences } from '@/lib/catalog/creation-intake';
import { storagePathFromPublicUrl } from '@/lib/storage';
import { detectStrategy } from '@/lib/ai-photo-studio/category-strategies';
import { authorNewProduct, saveCreationFacts } from '@/lib/catalog/narrative-service';
import {isSourcePhoto} from '@/lib/catalog/raw-photo-reference';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession, requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 150;

const CANONICAL_STOCK_VISIBILITY = [
  'IN_STOCK_ONLY',
  'SHOW_ALL',
  'HIDE_STOCK',
] as const;

type CanonicalStockVisibility =
  (typeof CANONICAL_STOCK_VISIBILITY)[number];

function normalizeText(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text.length ? text : null;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);
}

function parseRequiredInt(value: unknown, field: string): number {
  const n = Number.parseInt(String(value), 10);
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid integer for ${field}`);
  }
  return n;
}

function parseOptionalInt(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : undefined;
}

function parseOptionalFloat(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : undefined;
}

function parseOptionalDate(value: unknown): Date | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function asBoolean(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

function firstDefined<T>(...values: T[]): T | undefined {
  for (const value of values) {
    if (value !== undefined) return value;
  }
  return undefined;
}

function sanitizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeStockVisibility(value: unknown): CanonicalStockVisibility {
  const raw = normalizeText(value)?.toUpperCase();

  if (!raw) return 'IN_STOCK_ONLY';
  if (raw === 'SHOW_ALL' || raw === 'SHOW_EXACT') return 'SHOW_ALL';
  if (raw === 'HIDE_STOCK') return 'HIDE_STOCK';
  if (raw === 'LOW_STOCK_BADGE' || raw === 'IN_STOCK_ONLY') return 'IN_STOCK_ONLY';

  return 'IN_STOCK_ONLY';
}

function choosePrimaryImage(product: any): string | null {
  const preferred = product?.cataloguePreferredImage || null;

  const productImages = Array.isArray(product?.images)
    ? product.images.filter(Boolean)
    : [];

  if (preferred && productImages.includes(preferred)) return preferred;
  if (productImages.length > 0) return productImages[0];

  for (const variant of product?.variants || []) {
    const variantImages = Array.isArray(variant?.images)
      ? variant.images.filter(Boolean)
      : [];

    if (preferred && variantImages.includes(preferred)) return preferred;
    if (variantImages.length > 0) return variantImages[0];
  }

  return preferred || null;
}

async function buildUniqueSlug(name: string, incomingSlug?: unknown): Promise<string> {
  const baseSlug=sanitizeSlug(String(incomingSlug || '')) || productSlug(name);
  let slug=baseSlug;
  let suffix=2;
  while (await prisma.product.findUnique({where:{slug},select:{id:true}})) slug=baseSlug+'-'+suffix++;

  return slug;
}

async function buildSku(body: any): Promise<string> {
  const supplied = String(body?.sku || '').trim();
  if (supplied) return supplied;

  const { nextSku } = await import('@/lib/sku-generator');
  const category = await prisma.category.findUnique({
    where: { id: String(body.categoryId) },
    select: { name: true },
  });

  return nextSku({
    craft: body?.craft || undefined,
    categoryName: category?.name || undefined,
  });
}

function setIfPresent(target: Record<string, any>, key: string, value: unknown) {
  if (value !== undefined && value !== null && value !== '') {
    target[key] = value;
  }
}

function buildCreateData(body: any, slug: string, sku: string): any {
  const editionSizeInput = firstDefined(body.editionSize, body.editionTotal);
  const aiRoomEligibleInput = firstDefined(body.aiRoomEligible, body.aiStylistEligible);

  const data: Record<string, any> = {
    name: String(body.name).trim(),
    slug,
    sku,
    categoryId: String(body.categoryId),

    mrp: parseRequiredInt(body.mrp, 'mrp'),
    sellingPrice: parseRequiredInt(body.sellingPrice, 'sellingPrice'),

    images: normalizeStringArray(body.images),
    badges: normalizeStringArray(body.badges),

    status: normalizeText(body.status) || 'DRAFT',

    aiTryOnEligible: asBoolean(body.aiTryOnEligible),
    aiRoomEligible: asBoolean(aiRoomEligibleInput),
    arTryOnEligible: asBoolean(body.arTryOnEligible),
    codEligible: asBoolean(body.codEligible),
    returnEligible: asBoolean(body.returnEligible),

    catalogueFeatured: asBoolean(body.catalogueFeatured),
    catalogueBestseller: asBoolean(body.catalogueBestseller),
    catalogueEditorial: asBoolean(body.catalogueEditorial),
    cataloguePinHero: asBoolean(body.cataloguePinHero),
    catalogueExclude: asBoolean(body.catalogueExclude),
    catalogueImageApproved: asBoolean(body.catalogueImageApproved),
    catalogueStockVisibility: normalizeStockVisibility(body.catalogueStockVisibility),
  };

  setIfPresent(data, 'shortName', normalizeText(body.shortName));
  setIfPresent(data, 'poeticLine', normalizeText(body.poeticLine));
  setIfPresent(data, 'description', normalizeText(body.description));
  setIfPresent(data, 'story', normalizeText(body.story));
  setIfPresent(data, 'craftNote', normalizeText(body.craftNote));
  setIfPresent(data, 'careInstructions', normalizeText(body.careInstructions));
  setIfPresent(data, 'sustainabilityNote', normalizeText(body.sustainabilityNote));

  setIfPresent(data, 'craft', normalizeText(body.craft));
  setIfPresent(data, 'region', normalizeText(body.region));
  setIfPresent(data, 'state', normalizeText(body.state));
  setIfPresent(data, 'cluster', normalizeText(body.cluster));
  setIfPresent(data, 'artisanName', normalizeText(body.artisanName));
  setIfPresent(data, 'material', normalizeText(body.material));
  setIfPresent(data, 'technique', normalizeText(body.technique));
  setIfPresent(data, 'occasion', normalizeText(body.occasion));

  setIfPresent(data, 'salePrice', parseOptionalInt(body.salePrice));
  setIfPresent(data, 'saleStartsAt', parseOptionalDate(body.saleStartsAt));
  setIfPresent(data, 'saleEndsAt', parseOptionalDate(body.saleEndsAt));

  setIfPresent(data, 'gstRate', parseOptionalFloat(body.gstRate));
  setIfPresent(data, 'hsnCode', normalizeText(body.hsnCode));

  setIfPresent(data, 'video', normalizeText(body.video));

  setIfPresent(data, 'seoTitle', normalizeText(body.seoTitle));
  for (const key of ['semHeadline','semDescription','semKeywords']) setIfPresent(data,key,normalizeText(body[key]));
  setIfPresent(data, 'seoDesc', normalizeText(body.seoDesc));

  setIfPresent(data, 'returnPolicy', normalizeText(body.returnPolicy));
  setIfPresent(data, 'fulfilmentMode', normalizeText(body.fulfilmentMode));
  setIfPresent(data, 'depositPercent', parseOptionalInt(body.depositPercent));
  setIfPresent(data, 'releaseDate', parseOptionalDate(body.releaseDate));
  setIfPresent(data, 'editionSize', parseOptionalInt(editionSizeInput));
  setIfPresent(data, 'editionSold', parseOptionalInt(body.editionSold));

  setIfPresent(
    data,
    'cataloguePreferredImage',
    normalizeText(body.cataloguePreferredImage)
  );
  setIfPresent(data, 'catalogueAudienceTag', normalizeText(body.catalogueAudienceTag));
  setIfPresent(data, 'catalogueCtaMode', normalizeText(body.catalogueCtaMode));
  setIfPresent(data, 'catalogueStoryBlock', normalizeText(body.catalogueStoryBlock));
  setIfPresent(
    data,
    'catalogueImageQualityScore',
    parseOptionalInt(body.catalogueImageQualityScore)
  );

  return data;
}

export async function GET(request: Request) {
  const user = await getSession();

  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN', 'CONTENT_EDITOR', 'MARKETING_OPERATOR', 'MARKETING_MANAGER'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const audience = url.searchParams.get('audience');
    const excluded = url.searchParams.get('excluded');
    const hero = url.searchParams.get('hero');

    const where: any = {};

    if (status && status !== 'ALL') where.status = status;
    if (audience) where.catalogueAudienceTag = audience;
    if (excluded === 'true') where.catalogueExclude = true;
    if (excluded === 'false') where.catalogueExclude = false;
    if (hero === 'true') where.cataloguePinHero = true;

    const [products,counts] = await Promise.all([prisma.product.findMany({
      where,
      take: 200,
      orderBy: [{ cataloguePinHero: 'desc' }, { createdAt: 'desc' }],
      select: {
        aiRoomEligible:true, aiTryOnEligible:true, arTryOnEligible:true, catalogueAudienceTag:true, catalogueBestseller:true, catalogueCtaMode:true, catalogueEditorial:true, catalogueExclude:true, catalogueFeatured:true, catalogueImageApproved:true, catalogueImageQualityScore:true, cataloguePinHero:true, cataloguePreferredImage:true, catalogueStockVisibility:true, catalogueStoryBlock:true, craft:true, depositPercent:true, editionSize:true, editionSold:true, fulfilmentMode:true, id:true, images:true, material:true, mrp:true, name:true, occasion:true, region:true, releaseDate:true, saleEndsAt:true, salePrice:true, saleStartsAt:true, sellingPrice:true, shortName:true, sku:true, slug:true, status:true,
        category: {
          select: {
            id: true,
            name: true,
            slug: true,
            level: true,
            path: true,
          },
        },
        variants: {
          select: {
            id: true,
            inventory: true,
            lowStockThreshold: true,
            images: true,
          },
        },
      },
    }),prisma.product.groupBy({
      by: ['status'],
      _count: { _all: true },
    })]);

    const statusCounts = counts.reduce((acc, row) => {
      acc[row.status] = row._count._all;
      return acc;
    }, {} as Record<string, number>);

    return NextResponse.json({
      products: products.map((p: any) => ({
        id: p.id,
        slug: p.slug,
        sku: p.sku,
        name: p.name,
        shortName: p.shortName,
        craft: p.craft,
        region: p.region,
        material: p.material,
        occasion: p.occasion,

        category: p.category?.name || null,
        categoryId: p.category?.id || null,
        categorySlug: p.category?.slug || null,
        categoryPath: p.category?.path || null,
        categoryLevel: p.category?.level ?? null,

        mrp: p.mrp,
        sellingPrice: p.sellingPrice,
        salePrice: p.salePrice,
        saleStartsAt: p.saleStartsAt,
        saleEndsAt: p.saleEndsAt,
        status: p.status,

        image: choosePrimaryImage(p),
        totalInventory: (p.variants || []).reduce(
          (sum: number, v: any) => sum + (v.inventory || 0),
          0
        ),
        variantCount: (p.variants || []).length,
        lowStock: (p.variants || []).some(
          (v: any) => v.inventory > 0 && v.inventory <= (v.lowStockThreshold || 3)
        ),

        aiTryOnEligible: !!p.aiTryOnEligible,
        aiRoomEligible: !!p.aiRoomEligible,
        aiStylistEligible: !!p.aiRoomEligible,
        arTryOnEligible: !!p.arTryOnEligible,

        catalogueFeatured: !!p.catalogueFeatured,
        catalogueBestseller: !!p.catalogueBestseller,
        catalogueEditorial: !!p.catalogueEditorial,
        cataloguePinHero: !!p.cataloguePinHero,
        catalogueExclude: !!p.catalogueExclude,
        cataloguePreferredImage: p.cataloguePreferredImage || null,
        catalogueAudienceTag: p.catalogueAudienceTag || null,
        catalogueCtaMode: p.catalogueCtaMode || null,
        catalogueStoryBlock: p.catalogueStoryBlock || null,
        catalogueImageApproved: !!p.catalogueImageApproved,
        catalogueImageQualityScore: p.catalogueImageQualityScore ?? null,
        catalogueStockVisibility: normalizeStockVisibility(
          p.catalogueStockVisibility
        ),

        fulfilmentMode: p.fulfilmentMode || null,
        depositPercent: p.depositPercent ?? null,
        releaseDate: p.releaseDate ?? null,
        editionSize: p.editionSize ?? null,
        editionTotal: p.editionSize ?? null,
        editionSold: p.editionSold ?? null,
      })),
      statusCounts,
      readModel: {
        stockVisibility: CANONICAL_STOCK_VISIBILITY,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: error?.message || 'Failed to load products',
        products: [],
        statusCounts: {},
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const user = await getSession();

  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN', 'CONTENT_EDITOR', 'MARKETING_OPERATOR', 'MARKETING_MANAGER'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    let body = await request.json();
    const raw = body?.mode === 'raw-intake';
    if (raw && (!user || !requireRole(user,['ADMIN','SUPER_ADMIN','CONTENT_EDITOR']))) return NextResponse.json({error:'Catalogue editor access required.'},{status:403});

    const productId = user && creationProductId(user.id, body.creationKey);
    if (body.creationKey !== undefined && !productId) return NextResponse.json({error:'Invalid creation key.'},{status:400});
    const replay = async () => {
      if (!productId) return null;
      const product = await prisma.product.findUnique({where:{id:productId}});
      return product ? NextResponse.json({success:true,product}) : null;
    };
    const previous = await replay();
    if (previous) return previous;
    if (body.optionOf !== undefined && (typeof body.optionOf !== 'string' || !body.optionOf.trim())) {
      throw new CraftOptionError('Choose an existing piece.');
    }
    if (body.optionOf && !requireRole(user,['ADMIN','SUPER_ADMIN','CONTENT_EDITOR'])) throw new CraftOptionError('Catalogue access required.',403);
    const anchor = body.optionOf ? await prisma.product.findUnique({where:{id:body.optionOf},select:{id:true,craft:true,categoryId:true}}) : null;
    if (body.optionOf && !anchor?.craft?.trim()) throw new CraftOptionError('Save a craft on the original piece before adding an option.');
    if (anchor) {
      body.categoryId ||= anchor.categoryId;
      body.craft = anchor.craft;
      body.status = 'DRAFT';
    }
    let intake: Awaited<ReturnType<typeof draftFromOriginals>> | undefined;
    let notes = '', includeBanner = false;
    let features:FeaturePhoto[]=[];
    if (raw) {
      const originals = intakeReferences(body.images, storagePathFromPublicUrl);
      notes = typeof body.notes === 'string' ? body.notes.trim() : '';
      if (!productId || !originals.length || originals.length !== body.images?.length || !notes || notes.length > 6000)
        return NextResponse.json({error:'Upload product photos and enter up to 6,000 characters of product notes.'},{status:400});
      features=readFeaturePhotos(body.featurePhotos,originals);
      if (body.featurePhotos !== undefined && (!Array.isArray(body.featurePhotos) || features.length!==body.featurePhotos.length || originals.length-features.length>10 || originals.length===features.length))
        return NextResponse.json({error:'Attach 1–10 main photos and up to 8 additional feature photos.'},{status:400});
      const restored=await prisma.product.findUnique({where:{id:restoredDraftId(originals,notes)}});
      if (!anchor && restored?.status==='DRAFT' && (!body.categoryId || body.categoryId===restored.categoryId) && body.includeBanner!==true)
        return NextResponse.json({success:true,product:restored});
      includeBanner = body.includeBanner === true;
      const leaves = await intakeCategories(typeof body.categoryId === 'string' ? body.categoryId : undefined);
      intake = await draftFromOriginals(notes, originals, leaves,{features});
      // Commercial fields and publication decisions come exclusively from subsequent admin edits.
      body = {...intake.copy, categoryId:intake.category.id, pieceFacts:intake.pieceFacts, images:originals,
        generateCreatives:true, status:'DRAFT', mrp:0, sellingPrice:0, codEligible:true};
    }
    const refs = body.generateCreatives === true ? intakeReferences(body.images, storagePathFromPublicUrl) : [];
    if (body.generateCreatives === true && (!productId || !refs.length)) {
      return NextResponse.json({error:'Attach a product photograph from the console to generate creative options.'},{status:400});
    }

    if (body.mrp === undefined || body.mrp === null || body.mrp === '') {
      return NextResponse.json({ error: 'Missing field: mrp' }, { status: 400 });
    }

    if (
      body.sellingPrice === undefined ||
      body.sellingPrice === null ||
      body.sellingPrice === ''
    ) {
      return NextResponse.json(
        { error: 'Missing field: sellingPrice' },
        { status: 400 }
      );
    }

    if (!normalizeText(body.categoryId)) {
      return NextResponse.json(
        { error: 'Missing field: categoryId' },
        { status: 400 }
      );
    }

    if (body.status==='ACTIVE' && (!(Number(body.mrp)>0) || !(Number(body.sellingPrice)>0))) {
      return NextResponse.json({error:'Enter MRP and selling price before publishing.'},{status:400});
    }
    const draft = intake?.copy ?? (await authorNewProduct(body)).draft;
    if (!normalizeText(draft.name)) return NextResponse.json({error:'Add a working name for this product type so its listing has a title.'},{status:400});
    Object.assign(body,draft);
    if (anchor) { body.craft = anchor.craft; body.status = 'DRAFT'; }
    let slug = await buildUniqueSlug(String(body.name), body.slug);
    let sku = await buildSku(body);
    const userSuppliedSku = !!normalizeText(body.sku);

    let createdProduct: any = null;
    let lastError: any = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const data: any = buildCreateData(body, slug, sku);
        data.images=(data.images || []).filter((url:string)=>!refs.includes(url) && !isSourcePhoto(url));
        if (isSourcePhoto(data.cataloguePreferredImage)||refs.includes(data.cataloguePreferredImage)) data.cataloguePreferredImage=null;
        createdProduct = await prisma.$transaction(async tx=>{
          const item=await tx.product.create({data: productId ? {...data,id:productId} : data});
          if (anchor) await changeCraftOption(tx,anchor.id,item.id,'link');
          if (refs.length && user) {
            const category=await tx.category.findUnique({where:{id:item.categoryId},select:{name:true,slug:true,path:true}});
            const strategy=detectStrategy({categoryName:[category?.name,category?.path].filter(Boolean).join(' '),categorySlug:category?.slug,
              productName:item.name,craft:item.craft});
            const family=galleryFamily([category?.slug,category?.path,category?.name,item.name].filter(Boolean).join(' '));
            const sourceUrls=intake?.studioReferences ?? refs;
            const direction=intake?.direction ?? readDirection(null);
            const gallerySpec={version:1,family,features:features.filter(f=>sourceUrls.includes(f.url)),direction:{
              ...direction,detail:direction.detail.map(n=>sourceUrls.indexOf(refs[n-1])+1).filter(n=>n>0)}};
            await tx.aiPhotoJob.create({data:{id:intakeJobId(item.id),productId:item.id,sourceImageUrls:intake?.studioReferences ?? refs,categorySlug:category?.slug,
              strategy,requestedByUserId:user.id,status:'QUEUED',gallerySpec,variantCount:gallerySize(family,sourceUrls.length),modelArchetype:'mixed',stylePreset:'editorial'}});
          }
          if (intake && user) {
            const options = intake.variants.length ? intake.variants : [{size:null,color:null}];
            await tx.variant.createMany({data:options.map((option,i)=>({size:option.size,color:option.color,images:[],productId:item.id,
              sku:item.sku+'-V'+String(i+1).padStart(2,'0'), inventory:0}))});
            await tx.cmsPage.create({data:{slug:rawBriefSlug(item.id),title:'Product intake · '+item.sku,
              pageType:'product-intake',template:'SYSTEM_JSON',status:'DRAFT',tags:intake.copySource==='notes'?['raw-copy-queued']:[],sections:{notes,originals:refs,variantSources:Object.fromEntries(intake.variants.map((v,i)=>[item.sku+'-V'+String(i+1).padStart(2,'0'),v.images])),features,includeBanner,copySource:intake.copySource,
                ...(intake.copySource==='notes'?{copyAttempt:'queued',copyBaseAt:item.updatedAt.toISOString()}: {})}}});
            if (includeBanner) {
              await tx.banner.create({data:{id:draftBannerId(item.id),position:'hero',title:item.name,subtitle:item.poeticLine,
                ctaText:'View piece',ctaUrl:'/products/'+item.slug,linkProductId:item.id,active:false}});
              await tx.aiPhotoJob.create({data:{id:bannerJobId(item.id),productId:item.id,requestedByUserId:user.id,
                categorySlug:intake.category.slug, strategy:detectStrategy({categoryName:intake.category.name, categorySlug:intake.category.slug,productName:item.name}),
                sourceImageUrls:intake.studioReferences, variantCount:1, modelArchetype:'mixed',stylePreset:'editorial', status:'QUEUED'}});
            }
          }
          await saveCreationFacts(tx,item.id,body.pieceFacts);
          return item;
        });
        break;
      } catch (error: any) {
        lastError = error;
        if (productId && error?.code === 'P2002') {
          const existing = await replay();
          if (existing) return existing;
        }

        const target = error?.meta?.target;
        const targetText = Array.isArray(target) ? target.join(',') : String(target || '');

        const isSkuCollision = error?.code === 'P2002' && targetText.includes('sku');
        const isSlugCollision = error?.code === 'P2002' && targetText.includes('slug');

        if (isSkuCollision && !userSuppliedSku) {
          sku = await buildSku(body);
          continue;
        }

        if (isSlugCollision) {
          slug = await buildUniqueSlug(String(body.name),body.slug);
          continue;
        }

        throw error;
      }
    }

    if (!createdProduct) {
      throw lastError || new Error('Failed to create product');
    }

    if (createdProduct.status === 'ACTIVE') revalidatePath('/');
    return NextResponse.json({
      success: true,
      product: createdProduct,
    });
  } catch (error: any) {
    if (error instanceof CraftOptionError) return NextResponse.json({error:error.message},{status:error.status});
    if (error instanceof IntakeError) return NextResponse.json({error:error.message},{status:error.status});
    const message =
      error?.code === 'P2002'
        ? 'SKU or slug already exists'
        : error?.message || 'Failed to create product';

    return NextResponse.json({ error: message }, { status: 500 });
  }
}

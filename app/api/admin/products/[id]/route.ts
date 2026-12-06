import { recommendedPhotoIds } from '@/lib/ai-photo-studio/selection';
import type { GalleryReview } from '@/lib/ai-photo-studio/gallery-review';
import { notesPageType, notesTemplate, notesSlug, readPieceFacts } from '@/lib/catalog/piece-notes';
import { editorSuggestions } from '@/lib/catalog/listing-editorial';
import { saveReviewedFacts } from '@/lib/catalog/reviewed-facts';
import {validStockQuantity} from '@/lib/catalog/variant-stock';
import { revalidatePath } from 'next/cache';
import {isSourcePhoto} from '@/lib/catalog/raw-photo-reference';
import { applyApprovedVariantsToProduct } from '@/lib/ai-photo-studio/generate';
import { intakeJobId, rawBriefSlug } from '@/lib/catalog/creation-intake';
// Admin single product endpoint - GET, PATCH, DELETE
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession, requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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

function parseOptionalInt(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : null;
}

function parseOptionalFloat(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return 0;
  const n = Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : 0;
}

function parseOptionalDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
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

function normalizeStockVisibility(
  value: unknown
): CanonicalStockVisibility {
  const raw = normalizeText(value)?.toUpperCase();

  if (!raw) return 'IN_STOCK_ONLY';
  if (raw === 'SHOW_ALL' || raw === 'SHOW_EXACT') return 'SHOW_ALL';
  if (raw === 'HIDE_STOCK') return 'HIDE_STOCK';
  if (raw === 'LOW_STOCK_BADGE' || raw === 'IN_STOCK_ONLY') return 'IN_STOCK_ONLY';

  return 'IN_STOCK_ONLY';
}

function normalizeProductForAdmin(product: any) {
  return {
    ...product,
    catalogueStockVisibility: normalizeStockVisibility(
      product?.catalogueStockVisibility
    ),
    aiRoomEligible: !!product?.aiRoomEligible,
    aiStylistEligible: !!product?.aiRoomEligible,
    editionSize: product?.editionSize ?? null,
    editionTotal: product?.editionSize ?? null,
  };
}

export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSession();

  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN', 'CONTENT_EDITOR'])) {
    return NextResponse.json(
      { error: 'Unauthorized — sign in as ADMIN/SUPER_ADMIN/CONTENT_EDITOR' },
      { status: 401 }
    );
  }

  const key = String(params.id || '').trim();
  if (!key) {
    return NextResponse.json({ error: 'Missing product identifier' }, { status: 400 });
  }

  try {
    const product = await prisma.product.findFirst({
      where: {
        OR: [
          { id: key },
          { slug: key },
          { slug: key.toLowerCase() },
          { sku: key },
          { sku: key.toUpperCase() },
        ],
      },
      include: {
        category: true,
        variants: { orderBy: { sku: 'asc' } },
        seller: true,
      },
    });

    if (!product) {
      const recent = await prisma.product.findFirst({
        where: {
          OR: [
            { id: { startsWith: key.slice(0, 6) } },
            { slug: { contains: key.slice(0, 6), mode: 'insensitive' } },
          ],
        },
        select: { id: true, slug: true, status: true },
      });

      console.warn(
        `[admin.products.GET] not found for key="${key}". Nearest match:`,
        recent || 'none'
      );

      return NextResponse.json(
        {
          error: `No product matches id/slug/sku "${key}"`,
          searched: key,
          nearest: recent || null,
        },
        { status: 404 }
      );
    }

    const pages = await prisma.cmsPage.findMany({
      where:{ slug:{in:[rawBriefSlug(product.id),notesSlug(product.id)]} },
      select:{slug:true,pageType:true,template:true,sections:true,updatedAt:true},
    });
    const source=pages.find(page=>page.slug===rawBriefSlug(product.id));
    const note=pages.find(page=>page.slug===notesSlug(product.id) && page.pageType===notesPageType && page.template===notesTemplate);
    const pieceFacts=readPieceFacts(note?.sections);
    const suggestions=editorSuggestions({...product,categoryName:product.category?.name,categoryPath:product.category?.path},source?.sections,pieceFacts);
    return NextResponse.json({
      product: {...normalizeProductForAdmin(product), pieceFacts,pieceNotesVersion:note?.updatedAt.toISOString() ?? null,suggestions,rawIntake:source?.sections ?? null},
      readModel: {
        stockVisibility: CANONICAL_STOCK_VISIBILITY,
      },
    });
  } catch (e: any) {
    console.error(
      `[admin.products.GET] error for key="${key}":`,
      e?.message,
      e?.stack
    );

    return NextResponse.json(
      {
        error: e.message || 'Database error',
        type: e?.code || e?.name || 'UnknownError',
        searched: key,
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSession();

  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN', 'CONTENT_EDITOR'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const lookupKey = String(params.id || '').trim();

    const existing = await prisma.product.findFirst({
      where: {
        OR: [
          { id: lookupKey },
          { slug: lookupKey },
          { slug: lookupKey.toLowerCase() },
          { sku: lookupKey },
          { sku: lookupKey.toUpperCase() },
        ],
      },
      select: { id: true, slug: true, images:true, mrp:true, sellingPrice:true, status:true,takedownAt:true,updatedAt:true,catalogueStockVisibility:true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    // The legacy editor submits a full snapshot. A tab opened before versioned
    // saves must reload once. Targeted API patches may still omit editVersion.
    const oldEditor = request.headers.get('referer')?.includes('/admin/products/') &&
      ['name','images','mrp','sellingPrice','description','seoTitle','story','badges'].every(field=>field in body);
    const version = typeof body.editVersion==='string' ? new Date(body.editVersion) : null;
    const conflict = 'This listing changed since you opened it. Reload the product before saving your edits.';
    if (!body.publishReviewed && ((oldEditor && !version) || (body.editVersion!==undefined &&
        (!version || version.getTime()!==existing.updatedAt.getTime())))) {
      return NextResponse.json({error:conflict},{status:409});
    }
    const editWhere = version ? {id:existing.id, updatedAt:version} : {id:existing.id};

    const stringFields = [
      'name',
      'shortName',
      'description',
      'craft',
      'region',
      'state',
      'cluster',
      'artisanName',
      'material',
      'technique',
      'occasion',
      'hsnCode',
      'categoryId',
      'poeticLine',
      'story',
      'craftNote',
      'careInstructions',
      'sustainabilityNote',
      'returnPolicy',
      'seoTitle',
      'seoDesc', 'semHeadline','semDescription','semKeywords',
      'status',
      'fulfilmentMode',
      'cataloguePreferredImage',
      'catalogueAudienceTag',
      'catalogueCtaMode',
      'catalogueStoryBlock',
    ] as const;

    const arrayFields = ['images', 'badges'] as const;

    const boolFields = [
      'aiTryOnEligible',
      'arTryOnEligible',
      'codEligible',
      'returnEligible',
      'catalogueFeatured',
      'catalogueBestseller',
      'catalogueEditorial',
      'cataloguePinHero',
      'catalogueExclude',
      'catalogueImageApproved',
    ] as const;

    const data: Record<string, any> = {};

    for (const key of stringFields) {
      if (body[key] !== undefined) {
        data[key] = body[key] === '' ? null : body[key];
      }
    }

    if (body.slug !== undefined) {
      if (body.slug === '') {
        data.slug = null;
      } else {
        const cleaned = sanitizeSlug(String(body.slug));
        // An editor may still have the previous address open during the canonical URL change.
        const oldChanderiSlug='gold-chanderi-saree-magenta-border-f88af';
        if (cleaned===oldChanderiSlug && existing.slug!==oldChanderiSlug) {
          if (existing.id!=='njp_restored_8eba2d6801cf19b2698054af88af') return NextResponse.json({error:'This URL redirects to an existing piece. Choose another URL.'},{status:409});
        } else data.slug = cleaned || null;
      }
    }

    if (body.mrp !== undefined) {
      data.mrp = parseOptionalInt(body.mrp);
    }

    if (body.sellingPrice !== undefined) {
      data.sellingPrice = parseOptionalInt(body.sellingPrice);
    }

    if (body.salePrice !== undefined) {
      data.salePrice = parseOptionalInt(body.salePrice);
    }

    if (body.depositPercent !== undefined) {
      data.depositPercent = parseOptionalInt(body.depositPercent);
    }

    if (body.editionSold !== undefined) {
      data.editionSold = parseOptionalInt(body.editionSold);
    }

    if (body.catalogueImageQualityScore !== undefined) {
      data.catalogueImageQualityScore = parseOptionalInt(
        body.catalogueImageQualityScore
      );
    }

    const editionSizeInput = firstDefined(body.editionSize, body.editionTotal);
    if (editionSizeInput !== undefined) {
      data.editionSize = parseOptionalInt(editionSizeInput);
    }

    if (body.gstRate !== undefined) {
      data.gstRate = parseOptionalFloat(body.gstRate);
    }

    if (body.saleStartsAt !== undefined) {
      data.saleStartsAt = parseOptionalDate(body.saleStartsAt);
    }

    if (body.saleEndsAt !== undefined) {
      data.saleEndsAt = parseOptionalDate(body.saleEndsAt);
    }

    if (body.releaseDate !== undefined) {
      data.releaseDate = parseOptionalDate(body.releaseDate);
    }

    for (const key of arrayFields) {
      if (Array.isArray(body[key])) {
        data[key] = body[key];
      }
    }

    for (const key of boolFields) {
      if (body[key] !== undefined) {
        data[key] = !!body[key];
      }
    }

    const aiRoomEligibleInput = firstDefined(
      body.aiRoomEligible,
      body.aiStylistEligible
    );
    if (aiRoomEligibleInput !== undefined) {
      data.aiRoomEligible = asBoolean(aiRoomEligibleInput);
    }

    if (body.catalogueStockVisibility !== undefined) {
      data.catalogueStockVisibility = normalizeStockVisibility(
        body.catalogueStockVisibility
      );
    }

    if ((data.status ?? existing.status)==='ACTIVE' && ((data.mrp ?? existing.mrp)<=0 || (data.sellingPrice ?? existing.sellingPrice)<=0)) {
      return NextResponse.json({error:'Enter MRP and selling price before publishing.'},{status:400});
    }
    if (data.name === null || data.name === '') {
      return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 });
    }

    if (
      data.slug !== undefined &&
      data.slug !== null &&
      String(data.slug).trim() === ''
    ) {
      return NextResponse.json({ error: 'Slug cannot be empty' }, { status: 400 });
    }

    if (
      data.catalogueStockVisibility &&
      !CANONICAL_STOCK_VISIBILITY.includes(data.catalogueStockVisibility)
    ) {
      return NextResponse.json(
        { error: 'Invalid catalogueStockVisibility value' },
        { status: 400 }
      );
    }

    const include={category:true,variants:{orderBy:{sku:'asc' as const}},seller:true};
    if (data.images?.some(isSourcePhoto) || isSourcePhoto(data.cataloguePreferredImage))
      return NextResponse.json({error:'Raw photos belong in the private brief. Choose reviewed listing photography.'},{status:400});
    const publishing=body.publishReviewed===true || (data.status==='ACTIVE' && ['DRAFT','PENDING_QC'].includes(existing.status));
    if (publishing && (existing.takedownAt || !['DRAFT','PENDING_QC'].includes(existing.status) || data.status!=='ACTIVE'))
      return NextResponse.json({error:'This product is not an eligible draft. Refresh its current status.'},{status:409});
    let selections:string[]=publishing && Array.isArray(body.approvedPhotoIds)?body.approvedPhotoIds:[];
    if (publishing && body.approvedPhotoIds===undefined && user && requireRole(user,['ADMIN','SUPER_ADMIN'])) {
      const job=await prisma.aiPhotoJob.findUnique({where:{id:intakeJobId(existing.id)},select:{galleryReview:true,variants:{select:{id:true,decision:true}}}});
      if (job) selections=recommendedPhotoIds(job.galleryReview as unknown as GalleryReview,job.variants);
    }
    if (selections.length && (!user || !requireRole(user,['ADMIN','SUPER_ADMIN'])))
      return NextResponse.json({error:'An administrator must approve generated photography.'},{status:403});
    if (publishing && !selections.length) {
      const brief=await prisma.cmsPage.findUnique({where:{slug:rawBriefSlug(existing.id)},select:{id:true}});
      if (brief && !(await prisma.aiPhotoVariant.count({where:{job:{productId:existing.id},decision:'APPROVED',url:{in:data.images??existing.images}}})))
        return NextResponse.json({error:'Select a finished studio view for the listing before publishing.'},{status:422});
    }
    const openingStock=publishing && Array.isArray(body.openingStock)?body.openingStock:[];
    if (openingStock.some((v:any)=>!v || typeof v.id!=='string' || !validStockQuantity(v.quantity) || !validStockQuantity(v.previous))) {
      return NextResponse.json({error:'Enter non-negative whole numbers for opening stock.'},{status:400});
    }
    const hasFacts=body.pieceFacts!==undefined;
    if (hasFacts && (!body.pieceFacts || typeof body.pieceFacts!=='object' || Array.isArray(body.pieceFacts) ||
       !(body.pieceNotesVersion===null || typeof body.pieceNotesVersion==='string' && Number.isFinite(Date.parse(body.pieceNotesVersion))))) {
      return NextResponse.json({error:'Refresh the product before saving the close-up details.'},{status:400});
    }
    const updated=publishing ? await prisma.$transaction(async tx=>{
      if (hasFacts) await saveReviewedFacts(tx,existing.id,body.pieceFacts,body.pieceNotesVersion,user!);
      for (const entry of openingStock) {
        const change=await tx.variant.updateMany({where:{id:entry.id,productId:existing.id,inventory:Number(entry.previous)},data:{inventory:Number(entry.quantity)}});
        if (!change.count) throw new Error('Stock changed while you reviewed this draft. Refresh before publishing.');
      }
      const hasStock=await tx.variant.count({where:{productId:existing.id,inventory:{gt:0}}});
      if (!hasStock && (data.catalogueStockVisibility??existing.catalogueStockVisibility)==='IN_STOCK_ONLY') data.catalogueStockVisibility='HIDE_STOCK';
      const saved=await tx.product.updateMany({where:{id:existing.id,status:existing.status,updatedAt:body.reviewedAt ? new Date(body.reviewedAt) : existing.updatedAt,takedownAt:null},
        data:{...data,status:'ACTIVE',catalogueExclude:false}});
      if (!saved.count) throw new Error('This draft changed while you reviewed it. Refresh before publishing.');
      if (selections.length) await applyApprovedVariantsToProduct(intakeJobId(existing.id),selections,user!.id,tx);
      return tx.product.findUniqueOrThrow({where:{id:existing.id},include});
    },{timeout:45000}) : hasFacts ? await prisma.$transaction(async tx=>{
      await saveReviewedFacts(tx,existing.id,body.pieceFacts,body.pieceNotesVersion,user!);
      return tx.product.update({where:editWhere,data,include});
    }) : await prisma.product.update({where:editWhere,data,include});

    if (publishing) {
      revalidatePath('/');
      revalidatePath('/products');
      revalidatePath('/products/'+updated.slug);
      if (updated.category?.slug) revalidatePath('/categories/'+updated.category.slug);
    }
    return NextResponse.json({
      success: true,
      product: normalizeProductForAdmin(updated),
      readModel: {
        stockVisibility: CANONICAL_STOCK_VISIBILITY,
      },
    });
  } catch (e: any) {
    if (e?.code==='P2025') return NextResponse.json({error:'This listing changed. Reload the product before saving your edits.'},{status:409});
    if (e?.message==='Piece notes changed') return NextResponse.json({error:'Another editor saved these details. Reload the product before saving.'},{status:409});
    const message =
      e?.code === 'P2002'
        ? 'SKU or slug already exists'
        : e?.message || 'Failed to update product';

    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSession();

  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const lookupKey = String(params.id || '').trim();

    const existing = await prisma.product.findFirst({
      where: {
        OR: [
          { id: lookupKey },
          { slug: lookupKey },
          { slug: lookupKey.toLowerCase() },
          { sku: lookupKey },
          { sku: lookupKey.toUpperCase() },
        ],
      },
      select: { id: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    await prisma.product.update({
      where: { id: existing.id },
      data: { status: 'ARCHIVED' },
    });

    return NextResponse.json({ success: true, archived: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

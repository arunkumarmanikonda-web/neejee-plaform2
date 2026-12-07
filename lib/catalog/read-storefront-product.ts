import { withCraftOptions } from '@/lib/catalog/craft-options';
import { notesPageType, notesSlug, notesTemplate, readPieceFacts } from '@/lib/catalog/piece-notes';
import { prisma } from '@/lib/prisma';
import {
  buildProductReadModel,
  type ProductReadSourceRow,
} from '@/lib/catalog/product-read';
import { mapPublicProductDetail } from '@/lib/catalog/public-product-detail';



export async function readStorefrontProduct(slug:string) {
    const row = await prisma.product.findFirst({
      where: {
        OR: [{ slug: slug }, { id: slug }, { sku: slug }],
        status: 'ACTIVE',
        takedownAt: null,
        catalogueExclude: false,
      },
      select: {
        id: true,
        slug: true,
        sku: true,
        sellerId: true,
        status: true,
        name: true,
        shortName: true,
        poeticLine: true,
        description: true,
        craft: true,
        region: true,
        state: true,
        cluster: true,
        artisanName: true,
        material: true,
        technique: true,
        occasion: true,
        story: true,
        craftNote: true,
        careInstructions: true,
        sustainabilityNote: true,
        mrp: true,
        sellingPrice: true,
        salePrice: true,
        saleStartsAt: true,
        saleEndsAt: true,
        gstRate: true,
        hsnCode: true,
        images: true,
        video: true,
        badges: true,
        catalogueFeatured: true,
        catalogueBestseller: true,
        catalogueEditorial: true,
        cataloguePinHero: true,
        catalogueExclude: true,
        cataloguePreferredImage: true,
        catalogueAudienceTag: true,
        catalogueCtaMode: true,
        catalogueStoryBlock: true,
        catalogueImageApproved: true,
        catalogueImageQualityScore: true,
        catalogueStockVisibility: true,
        codEligible: true,
        returnEligible: true,
        returnPolicy: true,
        fulfilmentMode: true,
        depositPercent: true,
        releaseDate: true,
        editionSize: true,
        editionSold: true,
        aiTryOnEligible: true,
        aiRoomEligible: true,
        arTryOnEligible: true,
        createdAt: true,
        updatedAt: true,
        seoTitle: true,
        seoDesc: true,
        category: {
          select: {
            id: true,
            slug: true,
            name: true,
            path: true,
            level: true,
            parentId: true,
            parent: {
              select: {
                id: true,
                slug: true,
                name: true,
                path: true,
                level: true,
                parentId: true,
                parent: {
                  select: {
                    id: true,
                    slug: true,
                    name: true,
                    path: true,
                    level: true,
                    parentId: true,
                  },
                },
              },
            },
          },
        },
        variants: {
          orderBy: { sku: 'asc' },
          select: {
            id: true,
            sku: true,
            size: true,
            color: true,
            colorHex: true,
            material: true,
            inventory: true,
            mrp: true,
            sellingPrice: true,
            lowStockThreshold: true,
            images: true,
          },
        },
        seller: {
          select: {
            businessName: true,
            contactName: true,
            region: true,
            craft: true,
          },
        },
      },
    });

    if (!row) {
      return null;
    }

    const now = new Date();
    const read = buildProductReadModel(
      row as unknown as ProductReadSourceRow,
      'public_api',
      now
    );

    const publishedPhotos=[...new Set([...row.images,...row.variants.flatMap(v=>v.images)])];
    const [options,notes,captions]=await Promise.all([
      withCraftOptions([{id:row.id}]),
      prisma.cmsPage.findFirst({where:{slug:notesSlug(row.id),status:'PUBLISHED',pageType:notesPageType,template:notesTemplate},select:{sections:true}}),
      publishedPhotos.length ? prisma.aiPhotoVariant.findMany({where:{job:{productId:row.id},decision:'APPROVED',url:{in:publishedPhotos}},select:{url:true,sceneNote:true}}) : [],
    ]);
    const galleryLabels=Object.fromEntries(captions.filter(v=>v.sceneNote).map(v=>[v.url,v.sceneNote]));
    return {...mapPublicProductDetail(row as any,read),galleryLabels,craftOptions:options[0].craftOptions,pieceFacts:readPieceFacts(notes?.sections)};
}

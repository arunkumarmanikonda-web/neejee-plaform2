import { withCraftOptions } from '@/lib/catalog/craft-options';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { publicListingStockWhere } from '@/lib/catalog/stock-visibility';
import { resolveMedia } from '@/lib/catalog/media-read';
import { isSoldOut } from '@/lib/fulfilment';
import type { ProductCardData } from '@/components/product/ProductCard';

export function publicProductWhere(): Prisma.ProductWhereInput {
  return {status:'ACTIVE', takedownAt:null, catalogueExclude:false,
    category:{active:true,hidden:false}, ...publicListingStockWhere()};
}

const select = {
  id:true, slug:true, name:true, shortName:true, poeticLine:true, createdAt:true,
  material:true, craft:true, technique:true, state:true, region:true, badges:true,
  images:true, cataloguePreferredImage:true, catalogueImageApproved:true, aiTryOnEligible:true,
  catalogueCtaMode:true, fulfilmentMode:true, editionSize:true, editionSold:true, catalogueStockVisibility:true,
  mrp:true, sellingPrice:true, salePrice:true, saleStartsAt:true, saleEndsAt:true,
  variants:{select:{id:true,color:true,inventory:true,images:true}}
} satisfies Prisma.ProductSelect;

export function homeProductCard(p: Prisma.ProductGetPayload<{select:typeof select}>): ProductCardData {
  const media = resolveMedia(p);
  const photos = [...new Set([media.approvedPrimaryImage, ...media.approvedGallery].filter((src): src is string => Boolean(src)))];
  return {
    id:p.id, slug:p.slug, name:p.name, shortName:p.shortName, poeticLine:p.poeticLine,
    technique:p.technique, state:p.state, colours:[...new Set(p.variants.flatMap(v => v.color && v.inventory>0 ? [v.color] : []))],
    material:p.material, craft:p.craft, region:p.region, mrp:p.mrp, sellingPrice:p.sellingPrice,
    salePrice:p.salePrice, saleStartsAt:p.saleStartsAt, saleEndsAt:p.saleEndsAt,
    images:photos, badges:p.badges, aiTryOnEligible:p.aiTryOnEligible && photos.length>0,
    buyable:(!p.catalogueCtaMode || p.catalogueCtaMode==='SHOP_NOW') && p.fulfilmentMode!=='PREORDER' && !isSoldOut(p) && p.variants.some(v => v.inventory>0),
    inventory:p.catalogueStockVisibility==='SHOW_ALL' ? p.variants.reduce((sum,v) => sum+v.inventory,0) : null,
  };
}

export type CatalogueCursor = {createdAt:string; id:string};
export type HomeCataloguePage = {products:ProductCardData[]; next:CatalogueCursor|null};
const pageSize = 12;

export async function readHomeCatalogue(after?: CatalogueCursor): Promise<HomeCataloguePage> {
  const visibility = publicProductWhere();
  const where:Prisma.ProductWhereInput = after ? {AND:[visibility,{OR:[
    {createdAt:{lt:new Date(after.createdAt)}}, {createdAt:new Date(after.createdAt),id:{gt:after.id}}
  ]}]} : visibility;
  const rows = await prisma.product.findMany({where,select,orderBy:[{createdAt:'desc'},{id:'asc'}],take:pageSize+1});
  const page = rows.slice(0,pageSize);
  const last = page.at(-1);
  return {products:await withCraftOptions(page.map(homeProductCard)),next:rows.length>pageSize && last ? {createdAt:last.createdAt.toISOString(),id:last.id} : null};
}

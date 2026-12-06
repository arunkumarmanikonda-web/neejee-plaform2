import {galleryFamily} from './ai-photo-studio/gallery-plan';
import {readFittingBrief} from './ai/saree-sources';
import { fittingReferences,sareeEvidence } from './ai/fitting-references';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { resolveMedia } from '@/lib/catalog/media-read';
import { buildPricing } from '@/lib/catalog/pricing-read';
import type { StudioMode } from '@/lib/studio';

const selection = {
  id:true, slug:true, name:true, material:true, craft:true, category:{select:{name:true}},
  mrp:true, sellingPrice:true, salePrice:true, saleStartsAt:true, saleEndsAt:true,
  images:true, catalogueImageApproved:true, cataloguePreferredImage:true,
  variants:{select:{id:true,sku:true,images:true,inventory:true,color:true,size:true},orderBy:{id:'asc'}},
} satisfies Prisma.ProductSelect;

function available(mode:StudioMode):Prisma.ProductWhereInput {
  return {
    status:'ACTIVE', takedownAt:null, catalogueExclude:false, catalogueImageApproved:true,
    catalogueStockVisibility:{in:['IN_STOCK_ONLY','LOW_STOCK_BADGE','SHOW_ALL','SHOW_EXACT','HIDE_STOCK']}, sellingPrice:{gt:0}, variants:{some:{inventory:{gt:0}}},
    OR:[{cataloguePreferredImage:{not:''}},{images:{isEmpty:false}},{variants:{some:{images:{isEmpty:false},inventory:{gt:0}}}}],
    ...(mode==='mirror'?{aiTryOnEligible:true}:{aiRoomEligible:true}),
  };
}
type Row = Prisma.ProductGetPayload<{select:typeof selection}>;
function present(p: Row, mode: StudioMode, includeDetails = false,brief?:unknown) {
  const media=resolveMedia(p);
  return {id:p.id, slug:p.slug, name:p.name, material:p.material, craft:p.craft, category:p.category.name,
    image:media.approvedPrimaryImage || '', images:media.approvedPrimaryImage?[media.approvedPrimaryImage]:[],
    sellingPrice:buildPricing(p).effectivePrice, mrp:p.mrp,
    variants:p.variants.filter(v=>v.inventory>0).map(v=>{
      const fitting = mode === 'mirror' ? fittingReferences(v.images,p.images,p.cataloguePreferredImage,p.variants.length) : null;
      const saree=mode==='mirror' && galleryFamily(p.category.name+' '+p.name)==='saree';
      const fittingReady=saree && fitting ? !!sareeEvidence(brief,v.sku,p.variants.length,fitting).primary : undefined;
      const display=fitting?.primary || (saree ? v.images.find(url=>media.approvedGallery.includes(url)) || (p.variants.length===1?media.approvedPrimaryImage:null) : null);
      return {fittingReady,id:v.id, size:v.size, color:v.color, image:fitting ? display : v.images[0] || null, inStock:true,
        ...(includeDetails && fitting ? {fabricDetails:fitting.details} : {})};
    }),
  };
}
export type StudioPiece = ReturnType<typeof present>;
export async function findStudioPiece(mode:StudioMode,key:string,includeDetails=false) {
  const product=await prisma.product.findFirst({where:{AND:[available(mode),{OR:[{id:key},{slug:key}]}]},select:selection});
  if(!product)return null;
  const brief=mode==='mirror' && galleryFamily(product.category.name+' '+product.name)==='saree' ? await readFittingBrief(product.id) : undefined;
  return present(product,mode,includeDetails,brief);
}
export async function studioShelf(mode:StudioMode,page:number) {
  const size=12;
  const where=available(mode);
  const count=await prisma.product.count({where});
  const pages=Math.max(1,Math.ceil(count/size));
  const current=Math.min(Math.max(1,page),pages);
  const products=await prisma.product.findMany({where,select:selection,orderBy:[{catalogueFeatured:'desc'},{createdAt:'desc'},{id:'asc'}],skip:(current-1)*size,take:size});
  return {pieces:products.map(p=>present(p,mode)),pages,current};
}

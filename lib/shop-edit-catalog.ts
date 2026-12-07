import { withCraftOptions } from '@/lib/catalog/craft-options';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { deriveStock, publicListingStockWhere } from '@/lib/catalog/stock-visibility';
import { resolveMedia } from '@/lib/catalog/media-read';
import { buildPricing } from '@/lib/catalog/pricing-read';
import { findSareeTerms } from './saree-vocabulary';
import { type Edit } from '@/lib/shop-edits';

export function editListingWhere(edit:Edit):Prisma.ProductWhereInput {
  return {
    status:'ACTIVE', takedownAt:null, catalogueExclude:false, sellingPrice:{gt:0},
    ...publicListingStockWhere(),
    category:{active:true,hidden:false,OR:[
      ...edit.paths.flatMap(path=>[{path},{path:{startsWith:path+'/'}}]),
      {slug:{in:[...edit.legacy, ...edit.paths.map(path => path.replaceAll('/', '-'))]}, OR:[{path:null},{path:''},{path:{startsWith:edit.slug==='home'||edit.slug==='furniture'?'home/':'women/'}}]},
    ]},
  };
}

// Fitting and campaign features need a stocked piece with approved photography.
export function editProductWhere(edit:Edit):Prisma.ProductWhereInput {
  return {AND:[editListingWhere(edit), {
    catalogueImageApproved:true, variants:{some:{inventory:{gt:0}}},
    OR:[{cataloguePreferredImage:{not:''}},{images:{isEmpty:false}},{variants:{some:{inventory:{gt:0},images:{isEmpty:false}}}}],
  }]};
}

const pick = {
  id:true,name:true,shortName:true,description:true,slug:true,material:true,technique:true,state:true,region:true,craft:true,poeticLine:true,images:true,badges:true,
  cataloguePreferredImage:true,catalogueImageApproved:true,catalogueStockVisibility:true,mrp:true,sellingPrice:true,salePrice:true,saleStartsAt:true,saleEndsAt:true,aiTryOnEligible:true,
  variants:{select:{id:true,images:true,inventory:true,color:true}}
} satisfies Prisma.ProductSelect;
const order:Prisma.ProductOrderByWithRelationInput[]=[{cataloguePinHero:'desc'},{catalogueFeatured:'desc'},{createdAt:'desc'},{id:'asc'}];
type Product=Prisma.ProductGetPayload<{select:typeof pick}>;
function card(p:Product) {
  const m=resolveMedia(p);
  const stock=deriveStock(p);
  return {id:p.id,name:p.name,shortName:p.shortName,slug:p.slug,material:p.material,technique:p.technique,state:p.state,colours:[...new Set(p.variants.flatMap(v=>v.color?[v.color]:[]))],region:p.region,craft:p.craft,poeticLine:p.poeticLine,badges:p.badges,
    sellingPrice:p.sellingPrice,mrp:p.mrp,salePrice:p.salePrice,saleStartsAt:p.saleStartsAt,saleEndsAt:p.saleEndsAt,
    inventory:stock.inStock ? stock.availableQuantity : 0,
    aiTryOnEligible:p.aiTryOnEligible && stock.inStock && m.hasApprovedMedia,price:buildPricing(p).effectivePrice,images:m.approvedGallery,cover:m.approvedPrimaryImage};
}
export async function editLead(edit:Edit) {
  const row=await prisma.product.findFirst({where:editProductWhere(edit),select:{...pick,variants:{...pick.variants,where:{inventory:{gt:0}}}},orderBy:order});
  if(!row) return null;
  const p=card(row);
  return {slug:p.slug,name:p.name,cover:p.cover,price:p.price,mirror:p.aiTryOnEligible,
    images:p.images,shortName:row.shortName,description:row.description,poeticLine:row.poeticLine,colour:p.colours[0],craft:p.craft || p.technique,material:p.material,region:p.region || p.state};
}
export async function homeEditPieces(edit:Edit) {
  const rows=await prisma.product.findMany({where:editListingWhere(edit),select:pick,orderBy:order,take:5});
  return withCraftOptions(rows.map(card));
}
export function sareeStyleWhere(textile:string):Prisma.ProductWhereInput {
  const terms=findSareeTerms(textile).filter(t=>!['silk','cotton'].includes(t.id));
  const words=[...new Set([textile.trim(), ...terms.flatMap(t=>[t.name,...t.aliases])])];
  const fields=['name','craft','material','technique','region','state','cluster'] as const;
  return {OR:words.flatMap(word=>fields.map(field=>({[field]:{contains:word,mode:'insensitive'}})))};
}
export async function readEdit(edit:Edit,requestedPage:number,colour = '',sort = 'featured',textile = '') {
  const base = editListingWhere(edit);
  const filters:Prisma.ProductWhereInput[]=[base];
  if(colour) filters.push({variants:{some:{color:colour}}});
  if(textile.trim()) {
    filters.push(sareeStyleWhere(textile));
  }
  const where:Prisma.ProductWhereInput={AND:filters};
  const ordered: Prisma.ProductOrderByWithRelationInput[] = sort === 'name' ? [{name:'asc'},{id:'asc'}] : sort === 'newest' ? [{createdAt:'desc'},{id:'asc'}] : order;
  const requested = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1;
  const getPage = (page:number) => prisma.product.findMany({where,select:pick,orderBy:ordered,skip:(page-1)*12,take:12});
  const [total,filtered,variants,firstPage]=await Promise.all([
    prisma.product.count({where:base}),
    filters.length>1 ? prisma.product.count({where}) : null,
    prisma.variant.findMany({where:{product:base,color:{not:null}},select:{color:true},distinct:['color'],orderBy:{color:'asc'}}),
    requested === 1 ? getPage(1) : null,
  ]);
  const matches=filtered ?? total;
  const pages = Math.max(1, Math.ceil(matches/12));
  const page = Math.min(pages, requested);
  const rows = firstPage ?? (matches ? await getPage(page) : []);
  return {pieces:await withCraftOptions(rows.map(card)),page,pages,total,matches,colours:variants.flatMap(v=>v.color?[v.color]:[])};
}

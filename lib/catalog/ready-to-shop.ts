import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import type { ProductReadModel } from './product-read';

// These two predicates partition visible listings before pagination.
export function stockGroup(available:boolean):Prisma.ProductWhereInput {
  const sold=prisma.product.fields.editionSold;
  if (available) return {AND:[
    {OR:[{catalogueCtaMode:null},{catalogueCtaMode:'SHOP_NOW'}]},
    {sellingPrice:{gt:0},variants:{some:{inventory:{gt:0}}}},
    {OR:[{fulfilmentMode:'IN_STOCK'},{fulfilmentMode:'LIMITED_DROP',editionSize:{gt:sold}}]},
  ]};
  return {OR:[
    {catalogueCtaMode:{not:'SHOP_NOW'}},{sellingPrice:{lte:0}},{variants:{none:{inventory:{gt:0}}}},
    {fulfilmentMode:'PREORDER'},{fulfilmentMode:'LIMITED_DROP',OR:[{editionSize:null},{editionSize:{lte:sold}}]},
  ]};
}
export function readyToShop(p:ProductReadModel) {
  return p.stock.inStock && (p.pricing.sellingPrice??0)>0 && (!p.catalogue.ctaMode || p.catalogue.ctaMode==='SHOP_NOW')
    && p.fulfilment.mode!=='PREORDER' && (p.fulfilment.mode!=='LIMITED_DROP' || (p.fulfilment.editionSize??0)>(p.fulfilment.editionSold??0));
}

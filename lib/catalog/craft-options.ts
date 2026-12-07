import type { CraftOption } from '@/components/product/CraftOptions';
import { prisma } from '@/lib/prisma';
import { resolveMedia } from './media-read';
import { publicListingStockWhere } from './stock-visibility';

import { craftKey, CraftOptionError } from './craft-option-membership';
export { changeCraftOption, CraftOptionError } from './craft-option-membership';

const summary = {id:true, name:true, sku:true, status:true, material:true} as const;
export async function readCraftEditor(id:string, query:string) {
  const anchor = await prisma.product.findUnique({where:{id},select:{...summary,craft:true,category:{select:{id:true,slug:true,name:true,path:true,level:true}},craftOptionGroup:true}});
  if (!anchor) throw new CraftOptionError('Product not found.',404);
  const term = query.trim().slice(0,120);
  const [members,candidates] = await Promise.all([
    anchor.craftOptionGroup ? prisma.product.findMany({where:{craftOptionGroup:anchor.craftOptionGroup,id:{not:id}},select:summary,orderBy:[{name:'asc'},{id:'asc'}]}) : [],
    craftKey(anchor.craft) ? prisma.$queryRaw<Array<Pick<typeof anchor,'id'|'name'|'sku'|'material'|'status'>>>`
      SELECT p.id, p.name, p.sku, p.material, p.status FROM public."Product" p
      WHERE p.id <> ${id} AND lower(btrim(p.craft)) = ${craftKey(anchor.craft)}
        AND (p."craftOptionGroup" IS NULL OR (p."craftOptionGroup" IS DISTINCT FROM ${anchor.craftOptionGroup}::uuid
          AND NOT EXISTS (SELECT 1 FROM public."Product" sibling WHERE sibling."craftOptionGroup" = p."craftOptionGroup" AND sibling.id <> p.id)))
        AND (strpos(lower(p.name), lower(${term})) > 0 OR strpos(lower(p.sku), lower(${term})) > 0)
      ORDER BY p.name, p.id LIMIT 30` : [],
  ]);
  return {anchor:{name:anchor.name,craft:anchor.craft,category:anchor.category},members,candidates};
}

export async function withCraftOptions<T extends {id:string|null}>(rows:T[]) {
  const ids = rows.flatMap(row => row.id ? [row.id] : []);
  const anchors = ids.length ? await prisma.product.findMany({where:{id:{in:ids},craftOptionGroup:{not:null},status:'ACTIVE',takedownAt:null,catalogueExclude:false,category:{active:true,hidden:false}},
    select:{id:true,craft:true,craftOptionGroup:true}}) : [];
  const groups = [...new Set(anchors.flatMap(row => row.craftOptionGroup ? [row.craftOptionGroup] : []))];
  const peers = groups.length ? await prisma.product.findMany({
    where:{craftOptionGroup:{in:groups},status:'ACTIVE',takedownAt:null,catalogueExclude:false,sellingPrice:{gt:0},
      category:{active:true,hidden:false},...publicListingStockWhere()},
    select:{id:true,slug:true,name:true,craft:true,craftOptionGroup:true,images:true,cataloguePreferredImage:true,catalogueImageApproved:true,
      variants:{select:{id:true,images:true,inventory:true}}},
    orderBy:[{name:'asc'},{id:'asc'}],
  }) : [];
  const key = (p:{craftOptionGroup:string|null; craft:string|null}) => p.craftOptionGroup+'/'+craftKey(p.craft);
  const byCraft = new Map<string,CraftOption[]>();
  for (const peer of peers) {
    if (!craftKey(peer.craft)) continue;
    const groupKey = key(peer);
    const options = byCraft.get(groupKey) || [];
    options.push({id:peer.id,name:peer.name,slug:peer.slug,image:resolveMedia(peer).approvedPrimaryImage});
    byCraft.set(groupKey,options);
  }
  const anchorsById = new Map(anchors.map(p=>[p.id,key(p)]));
  return rows.map(row => {
    const options = byCraft.get(anchorsById.get(row.id || '') || '') || [];
    return {...row,craftOptions:options.filter(option=>option.id !== row.id)};
  });
}

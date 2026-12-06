import {prisma} from '@/lib/prisma';
import {rawBriefSlug} from '@/lib/catalog/creation-intake';
import {providerPhoto} from '@/lib/catalog/raw-photo-storage';
import {fittingReferences,sareeEvidence} from './fitting-references';

export async function readFittingBrief(productId:string){
  const row=await prisma.cmsPage.findUnique({where:{slug:rawBriefSlug(productId)},select:{sections:true}});
  return row?.sections;
}

// Source URLs are resolved only inside the render request; storefront props contain display photos.
export async function providerSareeReferences(productId:string,variantId:string,origin:string){
  const [v,brief]=await Promise.all([
    prisma.variant.findFirst({where:{id:variantId,productId,inventory:{gt:0}},select:{sku:true,images:true,product:{select:{images:true,cataloguePreferredImage:true,_count:{select:{variants:true}}}}}}),
    readFittingBrief(productId),
  ]);
  if(!v)return null;
  const p=v.product,count=p._count.variants;
  const refs=sareeEvidence(brief,v.sku,count,fittingReferences(v.images,p.images,p.cataloguePreferredImage,count));
  if(!refs.primary)return null;
  const absolute=async (url:string)=>new URL(await providerPhoto(url),origin).href;
  const [primary,details]=await Promise.all([absolute(refs.primary),Promise.all(refs.details.map(async d=>({...d,image:await absolute(d.image)})))]);
  return {primary,details};
}

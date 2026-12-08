import {readFeaturePhotos, type FeaturePhoto} from './gallery-plan';
import { prisma } from '@/lib/prisma';
import { rawBriefSlug } from '@/lib/catalog/creation-intake';

export async function productPhotoGuidance(productId:string|null, originals:string[]) {
  const empty={note:'',features:[] as FeaturePhoto[]};
  if (!productId) return empty;
  const brief=await prisma.cmsPage.findUnique({where:{slug:rawBriefSlug(productId)},select:{sections:true}});
  const fields=brief?.sections;
  if (!fields || typeof fields!=='object' || Array.isArray(fields)) return empty;
  return {note:typeof fields.photoCorrection==='string' ? fields.photoCorrection.trim().slice(0,2000) : '',
    features:readFeaturePhotos(fields.features,originals)};
}

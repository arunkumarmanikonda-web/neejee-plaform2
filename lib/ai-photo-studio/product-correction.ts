import { prisma } from '@/lib/prisma';
import { rawBriefSlug } from '@/lib/catalog/creation-intake';

export async function productPhotoCorrection(productId:string|null) {
  if (!productId) return '';
  const brief=await prisma.cmsPage.findUnique({where:{slug:rawBriefSlug(productId)},select:{sections:true}});
  const fields=brief?.sections;
  if (!fields || typeof fields!=='object' || Array.isArray(fields)) return '';
  return typeof fields.photoCorrection==='string' ? fields.photoCorrection.trim().slice(0,2000) : '';
}

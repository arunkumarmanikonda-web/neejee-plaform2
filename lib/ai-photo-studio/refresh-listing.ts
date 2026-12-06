import {revalidatePath} from 'next/cache';
import {prisma} from '@/lib/prisma';

export async function refreshPhotoListing(jobId:string) {
  const job=await prisma.aiPhotoJob.findUnique({where:{id:jobId},select:{product:{select:{slug:true,status:true,category:{select:{slug:true,path:true}}}}}});
  const product=job?.product;
  if (product?.status!=='ACTIVE') return;
  revalidatePath('/');
  revalidatePath('/products');
  revalidatePath('/products/'+product.slug);
  for (const path of new Set([product.category.slug,product.category.path].filter(Boolean))) revalidatePath('/categories/'+path);
}

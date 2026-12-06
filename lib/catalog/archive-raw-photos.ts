import {prisma} from '@/lib/prisma';
import {archivePublicSource} from './raw-photo-storage';
import {rawPhotoRoute,studioPreviewPath} from './raw-photo-reference';
import {publicUrl} from '@/lib/storage';

async function archiveQueuedFile(path:string) {
  const privateUrl=rawPhotoRoute+path;
  if (!studioPreviewPath(privateUrl)) return archivePublicSource(path);
  const publicPhoto=publicUrl(path);
  // A rejected gallery image can be withdrawn only after the private studio copy is its review URL.
  const shotId=path.split('/').at(-1)!.slice(0,-4);
  await prisma.$transaction(async tx=>{
    const view=await tx.aiPhotoVariant.updateMany({where:{id:shotId,decision:'REJECTED',url:privateUrl},data:{url:privateUrl}});
    if (!view.count) return;
    const [product,variant,banner]=await Promise.all([
      tx.product.findFirst({where:{OR:[{images:{has:publicPhoto}},{cataloguePreferredImage:publicPhoto}]},select:{id:true}}),
      tx.variant.findFirst({where:{images:{has:publicPhoto}},select:{id:true}}),
      tx.banner.findFirst({where:{image:publicPhoto},select:{id:true}}),
    ]);
    if (!product && !variant && !banner) await archivePublicSource(path,'withdrawn-preview');
  },{timeout:45000});
}

export async function archiveQueuedSources() {
  const item=await prisma.cmsPage.findUnique({where:{slug:'private-source-photo-transfer'},select:{id:true,status:true,pageType:true,sections:true,updatedAt:true}});
  if (!item || item.status!=='DRAFT' || item.pageType!=='private-source-transfer' || !Array.isArray(item.sections)) return 0;
  const paths=item.sections.filter((p):p is string=>typeof p==='string');
  const finished=new Set<string>();
  for (let i=0;i<Math.min(48,paths.length);i+=3) {
    await Promise.all(paths.slice(i,i+3).map(async p=>{
      try {await archiveQueuedFile(p);finished.add(p);}
      catch {console.warn('[catalog.photos] Source transfer will retry');}
    }));
  }
  if (finished.size) await prisma.cmsPage.updateMany({where:{id:item.id,updatedAt:item.updatedAt},data:{sections:paths.filter(p=>!finished.has(p))}});
  return finished.size;
}

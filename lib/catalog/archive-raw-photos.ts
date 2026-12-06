import {prisma} from '@/lib/prisma';
import {archivePublicSource} from './raw-photo-storage';

export async function archiveQueuedSources() {
  const item=await prisma.cmsPage.findUnique({where:{slug:'private-source-photo-transfer'},select:{id:true,status:true,pageType:true,sections:true,updatedAt:true}});
  if (!item || item.status!=='DRAFT' || item.pageType!=='private-source-transfer' || !Array.isArray(item.sections)) return 0;
  const paths=item.sections.filter((p):p is string=>typeof p==='string');
  const finished=new Set<string>();
  for (let i=0;i<Math.min(48,paths.length);i+=3) {
    await Promise.all(paths.slice(i,i+3).map(async p=>{
      try {await archivePublicSource(p);finished.add(p);}
      catch {console.warn('[catalog.photos] Source transfer will retry');}
    }));
  }
  if (finished.size) await prisma.cmsPage.updateMany({where:{id:item.id,updatedAt:item.updatedAt},data:{sections:paths.filter(p=>!finished.has(p))}});
  return finished.size;
}

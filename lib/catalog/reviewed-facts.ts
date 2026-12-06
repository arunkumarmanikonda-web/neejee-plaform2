import type { Prisma } from '@prisma/client';
import { notesSlug, notesPageType, notesTemplate, readPieceFacts } from './piece-notes';

export async function saveReviewedFacts(tx:Prisma.TransactionClient,id:string,input:unknown,version:string|null,user:{id:string;role:string}) {
  const slug=notesSlug(id);
  const data={sections:readPieceFacts(input),status:'PUBLISHED' as const,publishedAt:new Date()};
  if (version===null) {
    try {
      await tx.cmsPage.create({data:{...data,slug,title:'Piece notes · '+id,pageType:notesPageType,template:notesTemplate}});
    } catch(error) {
      if ((error as {code?:string}).code==='P2002') throw Error('Piece notes changed');
      throw error;
    }
  } else {
    const saved=await tx.cmsPage.updateMany({where:{slug,pageType:notesPageType,template:notesTemplate,updatedAt:new Date(version)},data});
    if (!saved.count) throw Error('Piece notes changed');
  }
  await tx.financeAuditLog.create({data:{entityType:'ProductPieceNotes',entityId:id,action:version===null?'CREATE':'UPDATE',userId:user.id,userRole:user.role,fullSnapshot:JSON.stringify(data.sections)}});
}

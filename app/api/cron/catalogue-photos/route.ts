import { publishQueuedSelections } from '@/lib/ai-photo-studio/publish-selection';
import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { runAiPhotoJob } from '@/lib/ai-photo-studio/generate';
import { processQueuedRawCopy } from '@/lib/catalog/retry-raw-copy';
import {archiveQueuedSources} from '@/lib/catalog/archive-raw-photos';
import { intakePrefix } from '@/lib/catalog/creation-intake';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== 'Bearer ' + process.env.CRON_SECRET) {
    return NextResponse.json({error:'Unauthorized'},{status:401});
  }
  const [processed, copyProcessed, archivedSources] = await Promise.all([processQueuedPhotos(), processQueuedRawCopy(), archiveQueuedSources()]);
  const selectionsProcessed=await publishQueuedSelections();
  return NextResponse.json({processed, copyProcessed,archivedSources,selectionsProcessed});
}

async function processQueuedPhotos() {
  // A killed worker may have submitted its provider request. A staff retry is explicit.
  const stale = { gallerySpec:{equals:Prisma.DbNull}, id:{startsWith:intakePrefix}, status:'RUNNING' as const, startedAt:{lt:new Date(Date.now()-12*60*1000)} };
  await prisma.aiPhotoJob.updateMany({where:{...stale,variants:{none:{}}},data:{status:'FAILED',completedAt:new Date(),errorMessage:'Worker interrupted. Retry from the saved product.'}});
  await prisma.aiPhotoJob.updateMany({where:{...stale,variants:{some:{}}},data:{status:'COMPLETED',completedAt:new Date(),errorMessage:'Some options are ready for review.'}});
  const next = await prisma.aiPhotoJob.findMany({
    where:{OR:[{id:{startsWith:intakePrefix},status:'QUEUED'},{gallerySpec:{not:Prisma.DbNull},status:{in:['QUEUED','RUNNING']}}]},
    orderBy:{updatedAt:'asc'},take:3,select:{id:true},
  });
  return Promise.all(next.map(job=>runAiPhotoJob(job.id)));
}

import { prisma } from '@/lib/prisma';
import { sareeVocabulary } from '@/lib/saree-vocabulary';
import { editListingWhere, sareeStyleWhere } from '@/lib/shop-edit-catalog';
import { shopEdits } from '@/lib/shop-edits';

export async function GET(_request: Request, {params}: {params: Promise<{id:string}>}) {
  const {id} = await params;
  const term = sareeVocabulary.find(style => style.id === id);
  if (!term) return Response.json({available:false}, {status:404});
  const product = await prisma.product.findFirst({
    where:{AND:[editListingWhere(shopEdits[0]),sareeStyleWhere(term.name)]},
    select:{id:true}
  });
  return Response.json({available:Boolean(product)}, {headers:{'Cache-Control':'no-store'}});
}

type Review = {status:string;cover?:string|null;items?:{id:string;verdict:string}[]};
export function recommendedPhotoIds(review: Review | null | undefined, variants: {id:string;decision?:string}[]) {
  if (review?.status!=='complete') return [];
  const allowed=new Set(variants.filter(view=>view.decision!=='REJECTED' && view.decision!=='ARCHIVED').map(view=>view.id));
  const choices=(review.items??[]).filter(item=>item.verdict==='recommend' && allowed.has(item.id)).map(item=>item.id);
  return [...new Set(choices)].sort((a,b)=>Number(b===review.cover)-Number(a===review.cover));
}

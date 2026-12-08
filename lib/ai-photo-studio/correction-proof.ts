import { createHash } from 'node:crypto';
import type { GalleryRecipe, GallerySpec } from './gallery-plan';

export function correctionJobId(scope: {productId:string|null; variantId:string|null; sourceImageUrls:string[]}, note:string, strategy:string, spec:GallerySpec, model:string|null, style:string|null, scale:boolean, originalId:string) {
  const identity = [scope.productId ?? originalId, scope.variantId, scope.sourceImageUrls, strategy,
    spec.direction, spec.features, model, style, scale, note.trim().replace(/\s+/g,' ').toLowerCase()];
  return 'correction-'+createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0,40);
}

export function planCorrectionShots(id:string, recipes:GalleryRecipe[], proof:boolean) {
  return recipes.map((recipe, position)=>({
    id:id+'-view-'+(position+1), jobId:id, position, recipe,
    state:proof && position>0 ? 'HELD' : 'NEW',
  }));
}

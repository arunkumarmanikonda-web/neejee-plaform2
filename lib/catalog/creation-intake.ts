import {rawPhotoPath, isSourcePhoto} from './raw-photo-reference';
import { maxIntakePhotos } from '../ai-photo-studio/gallery-plan';
import { createHash } from 'node:crypto';

export const intakePrefix = 'intake-';

export function creationProductId(actor: string, key?: unknown) {
  if (typeof key !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(key)) return null;
  return 'njp_' + createHash('sha256').update(actor + ':' + key.toLowerCase()).digest('hex').slice(0, 32);
}

export function intakeJobId(productId: string) { return intakePrefix + productId; }

export function intakeReferences(images: unknown, getPath: (value: string) => string | null) {
  if (!Array.isArray(images)) return [];
  const refs = images.filter((url): url is string => typeof url === 'string' && !!(rawPhotoPath(url) || getPath(url)?.startsWith('products/')));
  return Array.from(new Set(refs)).slice(0, maxIntakePhotos);
}

export function reviewedImages(jobId: string, generated: string[], originals: string[]) {
  return [...new Set(generated.filter(url=>!originals.includes(url) && !isSourcePhoto(url)))];
}

export const rawBriefSlug = (id: string) => 'raw-product-brief-'+id;
export const draftBannerId = (id: string) => 'product-banner-'+id;
export const bannerJobId = (id: string) => 'intake-banner-'+id;

/** A one-off restored draft can also be resumed by retrying the exact original form. */
export function restoredDraftId(originals:string[], notes:string) {
  return 'njp_restored_'+createHash('sha256').update(JSON.stringify([originals,notes.trim()])).digest('hex').slice(0,28);
}

import { cookies } from 'next/headers';
import { reviewCookie } from './collection-review';

export async function isCollectionPreview() {
  return (await cookies()).get(reviewCookie)?.value === '1';
}

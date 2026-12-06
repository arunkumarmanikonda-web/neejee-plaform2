export type PieceView = { src: string; label: string; focus?: string; zoom?: number };

export function catalogueViews(images: string[]): PieceView[] {
  const photos = [...new Set(images.filter(Boolean))];
  return photos.map((src,i) => ({ src, label: photos.length === 1 ? 'Product photograph' : i ? 'Photo ' + (i+1) : 'Full view' }));
}

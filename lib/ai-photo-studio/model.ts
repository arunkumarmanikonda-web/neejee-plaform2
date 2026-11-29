export const PHOTO_STUDIO_MODEL = 'fal-ai/nano-banana-pro/edit';

// Standard 2K edit, USD per output, per fal.ai/models/fal-ai/nano-banana-pro/edit.
export function estimatedStudioCost(count: number): string {
  return 'US$' + (count * 0.15).toFixed(2);
}

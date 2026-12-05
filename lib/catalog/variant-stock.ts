export function validStockQuantity(value: unknown): boolean {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return false;
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 && count <= 2147483647;
}

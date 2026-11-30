import { createHash } from 'node:crypto';

export const accountDeletionPath = '/help/delete-account';
export const deletionKeyPrefix = 'account-deletion:';

// Use the account's own stable UUIDv8 request reference for concurrent submissions and retries.
export function accountDeletionReference(userId: string) {
  const bytes = createHash('sha256').update(deletionKeyPrefix + userId).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

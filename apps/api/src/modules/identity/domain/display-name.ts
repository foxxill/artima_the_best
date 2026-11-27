/** `anna.petrova@example.com` → `anna.petrova`. */
export function defaultDisplayName(email: string): string {
  const localPart = email.split('@')[0] ?? '';
  return localPart.length > 0 ? localPart : 'Покупатель';
}

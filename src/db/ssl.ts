/**
 * Neon strings carry sslmode=require, which pg 8 already treats as verify-full (and warns that pg 9
 * will weaken to libpq semantics). Pin verify-full explicitly: same behaviour today, no downgrade later.
 */
export function withVerifiedSsl(url: string): string {
  return url.replace(/([?&])sslmode=(prefer|require|verify-ca)(?=&|$)/, "$1sslmode=verify-full");
}

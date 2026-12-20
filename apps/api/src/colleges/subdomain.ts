/** Platform ko lagi surakshit rakhne naam; college le yo subdomain line paudaina. */
export const RESERVED_SUBDOMAINS = new Set([
  'www', 'api', 'app', 'admin', 'platform', 'mail', 'smtp', 'ftp', 'ns1', 'ns2',
  'cdn', 'static', 'assets', 'status', 'support', 'help', 'docs', 'blog',
  'dashboard', 'login', 'signup', 'auth', 'billing', 'staging', 'dev',
]);

export function subdomainProblem(subdomain: string): string | null {
  if (RESERVED_SUBDOMAINS.has(subdomain)) return 'This subdomain is reserved';
  if (subdomain.includes('--')) return 'Subdomain cannot contain consecutive hyphens';
  return null;
}
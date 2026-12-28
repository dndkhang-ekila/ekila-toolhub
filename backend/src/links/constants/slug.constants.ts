export const CUSTOM_SLUG_MIN_LENGTH = 3;
export const CUSTOM_SLUG_MAX_LENGTH = 32;
export const CUSTOM_SLUG_REGEX = /^[a-z0-9-_]{3,32}$/;

export const RESERVED_SLUGS = [
  'api',
  'admin',
  'administrator',
  'auth',
  'login',
  'register',
  'logout',
  'account',
  'dashboard',
  'settings',
  'tools',
  'shorten-url',
  'url-shortener',
  'links',
  'health',
  'status',
  'docs',
  'static',
  'assets',
  'robots',
  'sitemap',
  'favicon',
  'support',
  'official',
  'system',
  'root',
] as const;

export const FORBIDDEN_SLUG_KEYWORDS = [
  'phishing',
  'scam',
  'malware',
  'trojan',
  'ransomware',
  'hack',
  'crack',
  'keygen',
  'porn',
  'xxx',
  'sex',
  'casino',
  'betting',
  'gambling',
  'darkweb',
  'fraud',
  'steal',
  'drainer',
  'fuck',
  'shit',
  'bitch',
] as const;

export function findForbiddenSlugMatch(normalizedSlug: string): string | null {
  if ((RESERVED_SLUGS as readonly string[]).includes(normalizedSlug)) {
    return normalizedSlug;
  }

  for (const keyword of FORBIDDEN_SLUG_KEYWORDS) {
    if (normalizedSlug.includes(keyword)) {
      return keyword;
    }
  }

  return null;
}

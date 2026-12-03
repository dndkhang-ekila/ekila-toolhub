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

export type SlugValidationCode =
  | 'EMPTY'
  | 'VALID'
  | 'INVALID_FORMAT'
  | 'FORBIDDEN_WORD'
  | 'ALREADY_EXISTS';

export interface SlugValidationResult {
  valid: boolean;
  normalizedSlug: string;
  reasonCode: SlugValidationCode;
  message: string;
  matchedEntry?: string;
}

export function sanitizeSlugInput(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, CUSTOM_SLUG_MAX_LENGTH);
}

export function validateCustomSlug(rawSlug: string): SlugValidationResult {
  const normalizedSlug = (rawSlug || '').trim().toLowerCase();

  if (!normalizedSlug) {
    return {
      valid: true,
      normalizedSlug: '',
      reasonCode: 'EMPTY',
      message: '',
    };
  }

  if (
    normalizedSlug.length < CUSTOM_SLUG_MIN_LENGTH ||
    normalizedSlug.length > CUSTOM_SLUG_MAX_LENGTH ||
    !CUSTOM_SLUG_REGEX.test(normalizedSlug)
  ) {
    return {
      valid: false,
      normalizedSlug,
      reasonCode: 'INVALID_FORMAT',
      message:
        'Slug tùy chỉnh phải dài 3–32 ký tự và chỉ gồm chữ cái, số, dấu gạch ngang (-) hoặc gạch dưới (_).',
    };
  }

  if ((RESERVED_SLUGS as readonly string[]).includes(normalizedSlug)) {
    return {
      valid: false,
      normalizedSlug,
      reasonCode: 'FORBIDDEN_WORD',
      message:
        'Slug này thuộc từ khóa hệ thống hoặc danh sách từ cấm. Vui lòng chọn slug khác.',
      matchedEntry: normalizedSlug,
    };
  }

  for (const keyword of FORBIDDEN_SLUG_KEYWORDS) {
    if (normalizedSlug.includes(keyword)) {
      return {
        valid: false,
        normalizedSlug,
        reasonCode: 'FORBIDDEN_WORD',
        message:
          'Slug này thuộc từ khóa hệ thống hoặc danh sách từ cấm. Vui lòng chọn slug khác.',
        matchedEntry: keyword,
      };
    }
  }

  return {
    valid: true,
    normalizedSlug,
    reasonCode: 'VALID',
    message: 'Slug hợp lệ và có thể sử dụng.',
  };
}

export interface SlugAvailabilityApiResponse {
  slug: string;
  available: boolean;
  reasonCode: 'VALID' | 'INVALID_FORMAT' | 'FORBIDDEN_WORD' | 'ALREADY_EXISTS';
  message: string;
  matchedEntry?: string;
}

export async function checkSlugAvailabilityApi(
  slug: string,
  signal?: AbortSignal,
): Promise<SlugAvailabilityApiResponse> {
  const apiBase =
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) ||
    'http://localhost:4000/api/v1';

  const res = await fetch(
    `${apiBase}/links/check-slug/${encodeURIComponent(slug)}`,
    {
      method: 'GET',
      signal,
    },
  );

  if (!res.ok) {
    throw new Error('Không thể kiểm tra tính khả dụng của slug.');
  }

  return (await res.json()) as SlugAvailabilityApiResponse;
}

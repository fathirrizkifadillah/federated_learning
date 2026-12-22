import { TopicSlug, isValidTopicSlug } from '../../config/topics';

export const DAILY_COMMUNITY_PUBLISH_LIMIT = 3;

export interface ValidatedPostInput {
  title: string;
  excerpt: string;
  body: string;
  categorySlug: TopicSlug;
  language: 'id' | 'en';
  referenceUrls: string[];
  tags: string[];
  status: 'PUBLISHED' | 'DRAFT';
}

const PRIVATE_HOST_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|172\.(1[6-9]|2\d|3[01])\.)/i;

/**
 * Strips all HTML/script/style markup and control characters to strictly prevent Stored XSS.
 */
export function sanitizePlainText(input: unknown, preserveNewlines = false): string {
  if (typeof input !== 'string') return '';
  let text = input
    .replace(/\0/g, '')
    .replace(/<(script|style|iframe|object|embed|svg)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '');

  if (preserveNewlines) {
    text = text
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } else {
    text = text.replace(/\s+/g, ' ').trim();
  }

  return text;
}

function validateReferenceEntry(raw: unknown): string {
  const cleaned = sanitizePlainText(raw, false);
  if (!cleaned || cleaned.length > 500) {
    throw {
      statusCode: 400,
      code: 'INVALID_REFERENCE_URL',
      message: 'Every reference must be a valid non-empty citation containing a public https:// URL (max 500 chars).',
    };
  }

  const urlMatch = cleaned.match(/https?:\/\/[^\s)]+/i);
  if (!urlMatch) {
    throw {
      statusCode: 400,
      code: 'REFERENCE_URL_REQUIRED',
      message: `Reference "${cleaned.slice(0, 60)}" must include a valid https:// source URL.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(urlMatch[0].replace(/[.,;]+$/, ''));
  } catch {
    throw {
      statusCode: 400,
      code: 'INVALID_REFERENCE_URL',
      message: `Malformed source URL: ${urlMatch[0]}`,
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw {
      statusCode: 400,
      code: 'INVALID_REFERENCE_URL',
      message: 'Only http:// and https:// source URLs are allowed.',
    };
  }

  if (!parsed.hostname.includes('.') || PRIVATE_HOST_REGEX.test(parsed.hostname)) {
    throw {
      statusCode: 400,
      code: 'INVALID_REFERENCE_URL',
      message: 'Source URL must point to a public external domain.',
    };
  }

  return cleaned;
}

export function validatePostPayload(rawBody: Record<string, unknown>): ValidatedPostInput {
  const title = sanitizePlainText(rawBody.title, false);
  if (title.length < 12 || title.length > 180) {
    throw {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Title must be between 12 and 180 characters.',
    };
  }

  const body = sanitizePlainText(rawBody.body, true);
  if (body.length < 300 || body.length > 25000) {
    throw {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Article body must be between 300 and 25,000 characters of factual content.',
    };
  }

  let excerpt = sanitizePlainText(rawBody.excerpt, false);
  if (!excerpt) {
    const firstPara = body.split('\n\n')[0] || body;
    excerpt = firstPara.length > 220 ? firstPara.slice(0, 217).trimEnd() + '...' : firstPara;
  } else if (excerpt.length > 340) {
    excerpt = excerpt.slice(0, 337).trimEnd() + '...';
  }

  const rawCategory = String(rawBody.categorySlug || rawBody.category || '').toLowerCase().trim();
  if (!isValidTopicSlug(rawCategory)) {
    throw {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid categorySlug. Choose one of the 8 supported editorial topics.',
    };
  }

  const rawLang = String(rawBody.language || 'id').toLowerCase().trim();
  if (rawLang !== 'id' && rawLang !== 'en') {
    throw {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Language must be "id" or "en".',
    };
  }

  const rawRefs = rawBody.referenceUrls;
  if (!Array.isArray(rawRefs) || rawRefs.length < 1 || rawRefs.length > 10) {
    throw {
      statusCode: 400,
      code: 'REFERENCE_URL_REQUIRED',
      message: 'At least 1 verified source URL (and at most 10) is required to publish factual content.',
    };
  }
  const referenceUrls = rawRefs.map(validateReferenceEntry);

  const rawTags = Array.isArray(rawBody.tags) ? rawBody.tags : [];
  const tags = Array.from(
    new Set(
      rawTags
        .map((t) =>
          sanitizePlainText(t, false)
            .toLowerCase()
            .replace(/[^a-z0-9-\s]/g, '')
            .replace(/\s+/g, '-')
            .slice(0, 32)
        )
        .filter((t) => t.length >= 2)
    )
  ).slice(0, 6);

  const rawStatus = String(rawBody.status || 'PUBLISHED').toUpperCase();
  const status: 'PUBLISHED' | 'DRAFT' = rawStatus === 'DRAFT' ? 'DRAFT' : 'PUBLISHED';

  return {
    title,
    excerpt,
    body,
    categorySlug: rawCategory,
    language: rawLang,
    referenceUrls,
    tags,
    status,
  };
}

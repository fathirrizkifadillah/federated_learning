export const CATEGORY_SLUGS = [
  'ai',
  'sports',
  'history',
  'science',
  'economy',
  'health',
  'climate',
  'culture',
  'politics',
] as const;

export type CategorySlug = (typeof CATEGORY_SLUGS)[number];

export const CATEGORY_INDEX: Record<CategorySlug, number> = {
  ai: 0,
  sports: 1,
  history: 2,
  science: 3,
  economy: 4,
  health: 5,
  climate: 6,
  culture: 7,
  politics: 8,
};

export interface CategoryMeta {
  slug: CategorySlug;
  idLabel: string;
  enLabel: string;
  shortId: string;
  shortEn: string;
}

export const CATEGORY_LIST: readonly CategoryMeta[] = [
  { slug: 'ai', idLabel: 'Teknologi & AI', enLabel: 'AI & Tech', shortId: 'Teknologi & AI', shortEn: 'AI & Tech' },
  { slug: 'politics', idLabel: 'Politik & Pemerintahan', enLabel: 'Politics & Policy', shortId: 'Politik', shortEn: 'Politics' },
  { slug: 'economy', idLabel: 'Ekonomi & Bisnis', enLabel: 'Economy & Business', shortId: 'Ekonomi', shortEn: 'Economy' },
  { slug: 'sports', idLabel: 'Olahraga', enLabel: 'Sports', shortId: 'Olahraga', shortEn: 'Sports' },
  { slug: 'science', idLabel: 'Sains & Antariksa', enLabel: 'Science & Space', shortId: 'Sains', shortEn: 'Science' },
  { slug: 'health', idLabel: 'Kesehatan', enLabel: 'Health & Medicine', shortId: 'Kesehatan', shortEn: 'Health' },
  { slug: 'climate', idLabel: 'Lingkungan & Iklim', enLabel: 'Climate & Nature', shortId: 'Iklim', shortEn: 'Climate' },
  { slug: 'history', idLabel: 'Sejarah', enLabel: 'History', shortId: 'Sejarah', shortEn: 'History' },
  { slug: 'culture', idLabel: 'Seni & Budaya', enLabel: 'Arts & Culture', shortId: 'Budaya', shortEn: 'Culture' },
] as const;

export function createUniformTopicWeights(): Record<CategorySlug, number> {
  const uniform = Number((1 / CATEGORY_SLUGS.length).toFixed(4));
  return {
    ai: uniform,
    sports: uniform,
    history: uniform,
    science: uniform,
    economy: uniform,
    health: uniform,
    climate: uniform,
    culture: uniform,
    politics: uniform,
  };
}

export function hydrateTopicWeights(raw?: Record<string, number>): Record<CategorySlug, number> {
  if (!raw || typeof raw !== 'object') {
    return createUniformTopicWeights();
  }
  const base = createUniformTopicWeights();
  let sum = 0;
  for (const slug of CATEGORY_SLUGS) {
    const val = typeof raw[slug] === 'number' && Number.isFinite(raw[slug]) && raw[slug] > 0 ? raw[slug] : 0.08;
    base[slug] = val;
    sum += val;
  }
  if (sum > 0) {
    for (const slug of CATEGORY_SLUGS) {
      base[slug] = Number((base[slug] / sum).toFixed(4));
    }
  }
  return base;
}

export function normalizeCategorySlug(category?: string, categorySlug?: string): CategorySlug {
  const raw = (categorySlug || category || 'ai').toLowerCase().trim();

  if ((CATEGORY_SLUGS as readonly string[]).includes(raw)) {
    return raw as CategorySlug;
  }
  if (raw.includes('artificial') || raw.includes('intelligence') || raw.includes('kecerdasan') || raw.includes('tech') || raw.includes('tekno')) {
    return 'ai';
  }
  if (raw.includes('sport') || raw.includes('olahraga') || raw.includes('athlet')) {
    return 'sports';
  }
  if (raw.includes('histor') || raw.includes('sejarah') || raw.includes('archaeo')) {
    return 'history';
  }
  if (raw.includes('scien') || raw.includes('sains') || raw.includes('space') || raw.includes('antariksa') || raw.includes('fisika')) {
    return 'science';
  }
  if (raw.includes('econ') || raw.includes('ekonomi') || raw.includes('bisnis') || raw.includes('business') || raw.includes('financ')) {
    return 'economy';
  }
  if (raw.includes('health') || raw.includes('kesehatan') || raw.includes('medic') || raw.includes('kedokteran')) {
    return 'health';
  }
  if (raw.includes('climat') || raw.includes('iklim') || raw.includes('lingkungan') || raw.includes('environ') || raw.includes('nature')) {
    return 'climate';
  }
  if (raw.includes('cultur') || raw.includes('budaya') || raw.includes('seni') || raw.includes('art')) {
    return 'culture';
  }
  if (raw.includes('politic') || raw.includes('politik') || raw.includes('pemerintah') || raw.includes('policy') || raw.includes('diploma') || raw.includes('hukum')) {
    return 'politics';
  }

  return 'ai';
}

const LABELS: Record<CategorySlug, { id: string; en: string }> = Object.fromEntries(
  CATEGORY_LIST.map((c) => [c.slug, { id: c.idLabel, en: c.enLabel }])
) as Record<CategorySlug, { id: string; en: string }>;

export function getCategoryLabel(
  category: string | undefined,
  categorySlug: string | undefined,
  lang: 'id' | 'en'
): string {
  const slug = normalizeCategorySlug(category, categorySlug);
  return LABELS[slug][lang];
}

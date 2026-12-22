export const TOPIC_SLUGS = [
  'ai',
  'sports',
  'history',
  'science',
  'economy',
  'health',
  'climate',
  'culture',
] as const;

export type TopicSlug = (typeof TOPIC_SLUGS)[number];

export interface TopicDefinition {
  id: string;
  slug: TopicSlug;
  name: string;
  nameId: string;
  description: string;
  index: number;
}

export const TOPICS: readonly TopicDefinition[] = [
  {
    id: 'cat-ai-001',
    slug: 'ai',
    name: 'AI & Tech',
    nameId: 'Teknologi & AI',
    description: 'Artificial intelligence, machine learning, software engineering & compute',
    index: 0,
  },
  {
    id: 'cat-sports-002',
    slug: 'sports',
    name: 'Sports',
    nameId: 'Olahraga',
    description: 'Football, badminton, basketball, athletics, motorsport & sports science',
    index: 1,
  },
  {
    id: 'cat-history-003',
    slug: 'history',
    name: 'History',
    nameId: 'Sejarah',
    description: 'World civilizations, Nusantara heritage, geopolitics & archaeology',
    index: 2,
  },
  {
    id: 'cat-science-004',
    slug: 'science',
    name: 'Science & Space',
    nameId: 'Sains & Antariksa',
    description: 'Physics, astronomy, space exploration, biology & chemistry breakthroughs',
    index: 3,
  },
  {
    id: 'cat-economy-005',
    slug: 'economy',
    name: 'Economy & Business',
    nameId: 'Ekonomi & Bisnis',
    description: 'Macroeconomics, finance, global trade, entrepreneurship & industry',
    index: 4,
  },
  {
    id: 'cat-health-006',
    slug: 'health',
    name: 'Health & Medicine',
    nameId: 'Kesehatan',
    description: 'Public health, clinical research, nutrition, neuroscience & biotechnology',
    index: 5,
  },
  {
    id: 'cat-climate-007',
    slug: 'climate',
    name: 'Climate & Nature',
    nameId: 'Lingkungan & Iklim',
    description: 'Climate science, renewable energy, ecology, biodiversity & sustainability',
    index: 6,
  },
  {
    id: 'cat-culture-008',
    slug: 'culture',
    name: 'Arts & Culture',
    nameId: 'Seni & Budaya',
    description: 'Literature, architecture, cinema, music, design & cultural heritage',
    index: 7,
  },
] as const;

export const TOPIC_BY_SLUG: Record<TopicSlug, TopicDefinition> = Object.fromEntries(
  TOPICS.map((t) => [t.slug, t])
) as Record<TopicSlug, TopicDefinition>;

export function isValidTopicSlug(value: string): value is TopicSlug {
  return (TOPIC_SLUGS as readonly string[]).includes(value);
}

export function classifyTextToTopic(text: string, fallback: TopicSlug = 'science'): TopicSlug {
  const s = text.toLowerCase();
  if (/(artificial intelligence|\bai\b|machine learning|llm|neural|software|chip|semiconductor|cyber|komputer|kecerdasan buatan|teknologi|digital|algoritma|robot)/.test(s)) {
    return 'ai';
  }
  if (/(football|soccer|basketball|nba|fifa|olympic|badminton|tennis|formula 1|motogp|sepak bola|olahraga|bulu tangkis|timnas|liga|atlet|pertandingan|juara)/.test(s)) {
    return 'sports';
  }
  if (/(climate|carbon|renewable|solar|deforestation|wildlife|biodiversity|ocean|iklim|lingkungan|energi terbarukan|hutan|emisi|bencana alam|konservasi)/.test(s)) {
    return 'climate';
  }
  if (/(health|medical|vaccine|cancer|hospital|clinical|disease|virus|nutrition|kesehatan|medis|dokter|penyakit|rumah sakit|vaksin|gizi|obat)/.test(s)) {
    return 'health';
  }
  if (/(economy|inflation|bank|market|gdp|trade|startup|investment|finance|ekonomi|bisnis|saham|rupiah|inflasi|investasi|perdagangan|industri|keuangan)/.test(s)) {
    return 'economy';
  }
  if (/(nasa|space|planet|galaxy|quantum|physics|astronomy|telescope|biology|sains|antariksa|luar angkasa|fisika|kimia|astronomi|penelitian|ilmuwan)/.test(s)) {
    return 'science';
  }
  if (/(history|ancient|empire|war|archaeolog|century|museum|colonial|sejarah|kerajaan|arkeologi|prasasti|perang|kemerdekaan|abad|peradaban)/.test(s)) {
    return 'history';
  }
  if (/(culture|music|film|cinema|literature|architecture|art|festival|heritage|budaya|seni|sastra|musik|film|arsitektur|tradisi|warisan)/.test(s)) {
    return 'culture';
  }
  return fallback;
}

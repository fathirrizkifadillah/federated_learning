export const TOPIC_SLUGS = [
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
  {
    id: 'cat-politics-009',
    slug: 'politics',
    name: 'Politics & Policy',
    nameId: 'Politik & Pemerintahan',
    description: 'Elections, parliament, diplomacy, public policy, law & global geopolitics',
    index: 8,
  },
] as const;

export const TOPIC_BY_SLUG: Record<TopicSlug, TopicDefinition> = Object.fromEntries(
  TOPICS.map((t) => [t.slug, t])
) as Record<TopicSlug, TopicDefinition>;

export function isValidTopicSlug(value: string): value is TopicSlug {
  return (TOPIC_SLUGS as readonly string[]).includes(value);
}

export function classifyTextToTopic(text: string, fallback: TopicSlug = 'politics'): TopicSlug {
  const s = text.toLowerCase();
  if (/(artificial intelligence|\bai\b|machine learning|\bllm\b|neural|software|semiconductor|cybersecurity|komputer|kecerdasan buatan|teknologi digital|algoritma|robot)/.test(s)) {
    return 'ai';
  }
  if (/(football|soccer|basketball|\bnba\b|\bfifa\b|olympic|badminton|tennis|formula 1|motogp|sepak bola|olahraga|bulu tangkis|timnas|liga|atlet|pertandingan|juara)/.test(s)) {
    return 'sports';
  }
  if (/(politics|political|election|parliament|senate|congress|president|prime minister|minister|diplomacy|geopolitics|foreign policy|government|constitution|legislation|sanctions|nato|united nations|politik|pemerintah|presiden|menteri|\bdpr\b|\bmpr\b|\bkpu\b|pemilu|pilkada|parlemen|kebijakan publik|konstitusi|diplomasi|partai|undang-undang|mahkamah|hukum|pengadilan)/.test(s)) {
    return 'politics';
  }
  if (/(climate|carbon|renewable|solar|deforestation|wildlife|biodiversity|ocean|iklim|lingkungan|energi terbarukan|hutan|emisi|bencana alam|konservasi)/.test(s)) {
    return 'climate';
  }
  if (/(health|medical|vaccine|cancer|hospital|clinical|disease|virus|nutrition|kesehatan|medis|dokter|penyakit|rumah sakit|vaksin|gizi|obat)/.test(s)) {
    return 'health';
  }
  if (/(economy|inflation|central bank|stock market|\bgdp\b|trade|startup|investment|finance|ekonomi|bisnis|saham|rupiah|inflasi|investasi|perdagangan|industri|keuangan)/.test(s)) {
    return 'economy';
  }
  if (/(nasa|space|planet|galaxy|quantum|physics|astronomy|telescope|biology|sains|antariksa|luar angkasa|fisika|kimia|astronomi|penelitian|ilmuwan)/.test(s)) {
    return 'science';
  }
  if (/(history|ancient|empire|archaeolog|century|museum|colonial|sejarah|kerajaan|arkeologi|prasasti|kemerdekaan|abad|peradaban)/.test(s)) {
    return 'history';
  }
  if (/(culture|music|film|cinema|literature|architecture|\bart\b|festival|heritage|budaya|seni|sastra|musik|arsitektur|tradisi|warisan)/.test(s)) {
    return 'culture';
  }
  return fallback;
}

import { TopicSlug } from '../../config/topics';

export interface VerifiedNewsFeed {
  id: string;
  outlet: string;
  url: string;
  language: 'id' | 'en';
  defaultTopic: TopicSlug;
  useKeywordClassifier?: boolean;
  maxItems?: number;
}

/**
 * Curated list of genuine, reliable, public RSS/Atom feeds across all 9 topics in ID & EN.
 * Only factual summaries + verified canonical source links are stored (respecting copyright & attribution).
 */
export const VERIFIED_NEWS_FEEDS: VerifiedNewsFeed[] = [
  // --- Indonesian (ID) ---
  {
    id: 'antara-politik',
    outlet: 'ANTARA News Politik',
    url: 'https://www.antaranews.com/rss/politik.xml',
    language: 'id',
    defaultTopic: 'politics',
    maxItems: 14,
  },
  {
    id: 'antara-hukum',
    outlet: 'ANTARA News Hukum',
    url: 'https://www.antaranews.com/rss/hukum.xml',
    language: 'id',
    defaultTopic: 'politics',
    maxItems: 10,
  },
  {
    id: 'antara-tekno',
    outlet: 'ANTARA News Tekno',
    url: 'https://www.antaranews.com/rss/tekno.xml',
    language: 'id',
    defaultTopic: 'ai',
    maxItems: 12,
  },
  {
    id: 'antara-olahraga',
    outlet: 'ANTARA News Olahraga',
    url: 'https://www.antaranews.com/rss/olahraga.xml',
    language: 'id',
    defaultTopic: 'sports',
    maxItems: 12,
  },
  {
    id: 'antara-ekonomi',
    outlet: 'ANTARA News Ekonomi',
    url: 'https://www.antaranews.com/rss/ekonomi.xml',
    language: 'id',
    defaultTopic: 'economy',
    maxItems: 12,
  },
  {
    id: 'antara-lifestyle',
    outlet: 'ANTARA News Kesehatan & Gaya Hidup',
    url: 'https://www.antaranews.com/rss/lifestyle.xml',
    language: 'id',
    defaultTopic: 'health',
    useKeywordClassifier: true,
    maxItems: 10,
  },
  {
    id: 'antara-humaniora',
    outlet: 'ANTARA News Humaniora',
    url: 'https://www.antaranews.com/rss/humaniora.xml',
    language: 'id',
    defaultTopic: 'culture',
    useKeywordClassifier: true,
    maxItems: 12,
  },
  {
    id: 'antara-dunia',
    outlet: 'ANTARA News Dunia',
    url: 'https://www.antaranews.com/rss/dunia.xml',
    language: 'id',
    defaultTopic: 'politics',
    useKeywordClassifier: true,
    maxItems: 10,
  },
  {
    id: 'bbc-indonesia',
    outlet: 'BBC News Indonesia',
    url: 'https://feeds.bbci.co.uk/indonesia/rss.xml',
    language: 'id',
    defaultTopic: 'politics',
    useKeywordClassifier: true,
    maxItems: 14,
  },

  // --- English (EN) ---
  {
    id: 'bbc-politics',
    outlet: 'BBC Politics',
    url: 'https://feeds.bbci.co.uk/news/politics/rss.xml',
    language: 'en',
    defaultTopic: 'politics',
    maxItems: 14,
  },
  {
    id: 'bbc-world',
    outlet: 'BBC World News',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    language: 'en',
    defaultTopic: 'politics',
    useKeywordClassifier: true,
    maxItems: 10,
  },
  {
    id: 'arxiv-ai',
    outlet: 'arXiv CS.AI Preprints',
    url: 'https://export.arxiv.org/rss/cs.AI',
    language: 'en',
    defaultTopic: 'ai',
    maxItems: 12,
  },
  {
    id: 'bbc-tech',
    outlet: 'BBC Technology',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    language: 'en',
    defaultTopic: 'ai',
    maxItems: 10,
  },
  {
    id: 'bbc-sport',
    outlet: 'BBC Sport',
    url: 'https://feeds.bbci.co.uk/sport/rss.xml',
    language: 'en',
    defaultTopic: 'sports',
    maxItems: 12,
  },
  {
    id: 'nasa-breaking',
    outlet: 'NASA News',
    url: 'https://www.nasa.gov/rss/dyn/breaking_news.rss',
    language: 'en',
    defaultTopic: 'science',
    maxItems: 10,
  },
  {
    id: 'bbc-science',
    outlet: 'BBC Science & Environment',
    url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',
    language: 'en',
    defaultTopic: 'climate',
    useKeywordClassifier: true,
    maxItems: 12,
  },
  {
    id: 'bbc-business',
    outlet: 'BBC Business',
    url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    language: 'en',
    defaultTopic: 'economy',
    maxItems: 12,
  },
  {
    id: 'bbc-health',
    outlet: 'BBC Health',
    url: 'https://feeds.bbci.co.uk/news/health/rss.xml',
    language: 'en',
    defaultTopic: 'health',
    maxItems: 12,
  },
  {
    id: 'guardian-climate',
    outlet: 'The Guardian Environment',
    url: 'https://www.theguardian.com/environment/rss',
    language: 'en',
    defaultTopic: 'climate',
    maxItems: 10,
  },
  {
    id: 'bbc-culture',
    outlet: 'BBC Entertainment & Arts',
    url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',
    language: 'en',
    defaultTopic: 'culture',
    maxItems: 10,
  },
  {
    id: 'smithsonian-history',
    outlet: 'Smithsonian Magazine History',
    url: 'https://www.smithsonianmag.com/rss/history/',
    language: 'en',
    defaultTopic: 'history',
    maxItems: 10,
  },
];

import { TopicSlug } from '../../config/topics';

export interface VerifiedNewsFeed {
  id: string;
  outlet: string;
  url: string;
  language: 'id' | 'en';
  defaultTopic: TopicSlug;
  classificationMode: 'dedicated' | 'strict_classify';
  maxItems?: number;
}

/**
 * Curated list of genuine, high-signal, public RSS/Atom feeds across all 9 topics in ID & EN.
 * - `dedicated`: vertical editorial desk whose articles natively belong to `defaultTopic`
 *   (still filtered for noise and severe cross-topic outliers).
 * - `strict_classify`: general/multi-topic desk where each item MUST pass strict word-boundary
 *   topic scoring (score >= 4) or be skipped so off-topic crime/gossip never pollutes a topic.
 */
export const VERIFIED_NEWS_FEEDS: VerifiedNewsFeed[] = [
  // --- Indonesian (ID) ---
  {
    id: 'antara-politik',
    outlet: 'ANTARA News Politik',
    url: 'https://www.antaranews.com/rss/politik.xml',
    language: 'id',
    defaultTopic: 'politics',
    classificationMode: 'dedicated',
    maxItems: 14,
  },
  {
    id: 'antara-tekno',
    outlet: 'ANTARA News Tekno',
    url: 'https://www.antaranews.com/rss/tekno.xml',
    language: 'id',
    defaultTopic: 'ai',
    classificationMode: 'dedicated',
    maxItems: 12,
  },
  {
    id: 'antara-olahraga',
    outlet: 'ANTARA News Olahraga',
    url: 'https://www.antaranews.com/rss/olahraga.xml',
    language: 'id',
    defaultTopic: 'sports',
    classificationMode: 'dedicated',
    maxItems: 14,
  },
  {
    id: 'antara-ekonomi',
    outlet: 'ANTARA News Ekonomi',
    url: 'https://www.antaranews.com/rss/ekonomi.xml',
    language: 'id',
    defaultTopic: 'economy',
    classificationMode: 'strict_classify',
    maxItems: 14,
  },
  {
    id: 'antara-humaniora',
    outlet: 'ANTARA News Humaniora',
    url: 'https://www.antaranews.com/rss/humaniora.xml',
    language: 'id',
    defaultTopic: 'culture',
    classificationMode: 'strict_classify',
    maxItems: 14,
  },
  {
    id: 'antara-dunia',
    outlet: 'ANTARA News Dunia',
    url: 'https://www.antaranews.com/rss/dunia.xml',
    language: 'id',
    defaultTopic: 'politics',
    classificationMode: 'strict_classify',
    maxItems: 14,
  },
  {
    id: 'bbc-indonesia',
    outlet: 'BBC News Indonesia',
    url: 'https://feeds.bbci.co.uk/indonesia/rss.xml',
    language: 'id',
    defaultTopic: 'politics',
    classificationMode: 'strict_classify',
    maxItems: 16,
  },
  {
    id: 'mongabay-id',
    outlet: 'Mongabay Indonesia',
    url: 'https://www.mongabay.co.id/feed/',
    language: 'id',
    defaultTopic: 'climate',
    classificationMode: 'dedicated',
    maxItems: 12,
  },

  // --- English (EN) ---
  {
    id: 'bbc-politics',
    outlet: 'BBC Politics',
    url: 'https://feeds.bbci.co.uk/news/politics/rss.xml',
    language: 'en',
    defaultTopic: 'politics',
    classificationMode: 'dedicated',
    maxItems: 14,
  },
  {
    id: 'bbc-world',
    outlet: 'BBC World News',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    language: 'en',
    defaultTopic: 'politics',
    classificationMode: 'strict_classify',
    maxItems: 14,
  },
  {
    id: 'arxiv-ai',
    outlet: 'arXiv CS.AI Preprints',
    url: 'https://export.arxiv.org/rss/cs.AI',
    language: 'en',
    defaultTopic: 'ai',
    classificationMode: 'dedicated',
    maxItems: 12,
  },
  {
    id: 'bbc-tech',
    outlet: 'BBC Technology',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    language: 'en',
    defaultTopic: 'ai',
    classificationMode: 'strict_classify',
    maxItems: 12,
  },
  {
    id: 'bbc-sport',
    outlet: 'BBC Sport',
    url: 'https://feeds.bbci.co.uk/sport/rss.xml',
    language: 'en',
    defaultTopic: 'sports',
    classificationMode: 'dedicated',
    maxItems: 14,
  },
  {
    id: 'nasa-breaking',
    outlet: 'NASA News',
    url: 'https://www.nasa.gov/rss/dyn/breaking_news.rss',
    language: 'en',
    defaultTopic: 'science',
    classificationMode: 'dedicated',
    maxItems: 12,
  },
  {
    id: 'bbc-science',
    outlet: 'BBC Science & Environment',
    url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',
    language: 'en',
    defaultTopic: 'science',
    classificationMode: 'strict_classify',
    maxItems: 14,
  },
  {
    id: 'bbc-business',
    outlet: 'BBC Business',
    url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    language: 'en',
    defaultTopic: 'economy',
    classificationMode: 'strict_classify',
    maxItems: 14,
  },
  {
    id: 'bbc-health',
    outlet: 'BBC Health',
    url: 'https://feeds.bbci.co.uk/news/health/rss.xml',
    language: 'en',
    defaultTopic: 'health',
    classificationMode: 'strict_classify',
    maxItems: 14,
  },
  {
    id: 'guardian-climate',
    outlet: 'The Guardian Environment',
    url: 'https://www.theguardian.com/environment/rss',
    language: 'en',
    defaultTopic: 'climate',
    classificationMode: 'dedicated',
    maxItems: 12,
  },
  {
    id: 'bbc-culture',
    outlet: 'BBC Entertainment & Arts',
    url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',
    language: 'en',
    defaultTopic: 'culture',
    classificationMode: 'strict_classify',
    maxItems: 12,
  },
  {
    id: 'smithsonian-history',
    outlet: 'Smithsonian Magazine History',
    url: 'https://www.smithsonianmag.com/rss/history/',
    language: 'en',
    defaultTopic: 'history',
    classificationMode: 'dedicated',
    maxItems: 12,
  },
];

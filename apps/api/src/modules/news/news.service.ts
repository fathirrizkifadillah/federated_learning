import crypto from 'crypto';
import { SourceType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { TOPIC_BY_SLUG, classifyRssArticleStrict } from '../../config/topics';
import { VERIFIED_NEWS_FEEDS, VerifiedNewsFeed } from './news.feeds';

interface ParsedFeedEntry {
  title: string;
  link: string;
  description: string;
  publishedAt: Date;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function cleanLatexAccents(text: string): string {
  return text
    .replace(/\\\^a/g, 'â')
    .replace(/\\\^e/g, 'ê')
    .replace(/\\\^o/g, 'ô')
    .replace(/\\'e/g, 'é')
    .replace(/\\`e/g, 'è')
    .replace(/\\"u/g, 'ü')
    .replace(/\\"o/g, 'ö')
    .replace(/\\~n/g, 'ñ');
}

function stripHtmlClean(raw: string): string {
  const decoded = cleanLatexAccents(decodeHtmlEntities(raw || ''));
  return decoded
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? match[1].trim() : '';
}

function extractAtomLink(block: string): string {
  const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
  if (hrefMatch) return hrefMatch[1].trim();
  return stripHtmlClean(extractTag(block, 'link'));
}

function parseRssOrAtomXml(xml: string): ParsedFeedEntry[] {
  const entries: ParsedFeedEntry[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const atomMatches = itemMatches.length === 0 ? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || [] : [];
  const blocks = itemMatches.length > 0 ? itemMatches : atomMatches;

  for (const block of blocks) {
    const title = stripHtmlClean(extractTag(block, 'title'));
    const rawLink = itemMatches.length > 0 ? stripHtmlClean(extractTag(block, 'link')) : extractAtomLink(block);
    const contentEncoded = extractTag(block, 'content:encoded');
    const rawDesc =
      contentEncoded ||
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      extractTag(block, 'content');
    const description = stripHtmlClean(rawDesc);

    const rawDate =
      stripHtmlClean(extractTag(block, 'pubDate')) ||
      stripHtmlClean(extractTag(block, 'dc:date')) ||
      stripHtmlClean(extractTag(block, 'published')) ||
      stripHtmlClean(extractTag(block, 'updated'));

    if (!title || title.length < 10 || !rawLink || !/^https?:\/\//i.test(rawLink)) {
      continue;
    }

    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const publishedAt =
      Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() > Date.now() + 86_400_000
        ? new Date()
        : parsedDate;

    entries.push({
      title: title.slice(0, 220),
      link: rawLink,
      description: description.slice(0, 4000),
      publishedAt,
    });
  }

  return entries;
}

function makeNewsSlug(lang: string, topic: string, title: string, link: string): string {
  const hash = crypto.createHash('sha1').update(link).digest('hex').slice(0, 8);
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 56);
  return `news-${lang}-${topic}-${base || 'dispatch'}-${hash}`;
}

async function fetchSingleFeed(feed: VerifiedNewsFeed): Promise<{
  feedId: string;
  outlet: string;
  entries: ParsedFeedEntry[];
  ok: boolean;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(feed.url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'YNewsLiveAggregator/3.0 (+https://ynews.vedora.my.id)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) {
      return { feedId: feed.id, outlet: feed.outlet, entries: [], ok: false };
    }
    const xml = await res.text();
    const parsed = parseRssOrAtomXml(xml).slice(0, feed.maxItems || 10);
    return { feedId: feed.id, outlet: feed.outlet, entries: parsed, ok: true };
  } catch {
    clearTimeout(timeout);
    return { feedId: feed.id, outlet: feed.outlet, entries: [], ok: false };
  }
}

export class NewsService {
  static async listSources() {
    const liveCount = await prisma.post.count({
      where: { sourceType: SourceType.LIVE_NEWS_RSS },
    });
    const latestLive = await prisma.post.findFirst({
      where: { sourceType: SourceType.LIVE_NEWS_RSS },
      orderBy: { publishedAt: 'desc' },
      select: { publishedAt: true, title: true, authorName: true },
    });

    return {
      totalLiveNewsArticles: liveCount,
      lastPublishedAt: latestLive?.publishedAt.toISOString() || null,
      latestHeadline: latestLive?.title || null,
      sources: VERIFIED_NEWS_FEEDS.map((f) => ({
        id: f.id,
        outlet: f.outlet,
        language: f.language,
        defaultTopic: f.defaultTopic,
        url: f.url,
      })),
    };
  }

  static async syncLiveNews(options: { refreshExisting?: boolean } = {}) {
    const startedAt = Date.now();
    const feedResults = await Promise.all(VERIFIED_NEWS_FEEDS.map((f) => fetchSingleFeed(f)));

    const rowsToInsert: Array<{
      slug: string;
      title: string;
      body: string;
      excerpt: string;
      categoryId: string;
      authorName: string;
      externalUrl: string;
      wordCount: number;
      estimatedReadMin: number;
      language: string;
      sourceType: SourceType;
      referenceUrls: string[];
      publishedAt: Date;
    }> = [];

    const seenUrls = new Set<string>();
    const byTopic: Record<string, number> = {};
    const byLanguage: Record<string, number> = { id: 0, en: 0 };
    let reachableFeeds = 0;
    let skippedOffTopic = 0;

    for (let i = 0; i < VERIFIED_NEWS_FEEDS.length; i++) {
      const feed = VERIFIED_NEWS_FEEDS[i];
      const result = feedResults[i];
      if (result.ok) reachableFeeds += 1;

      for (const entry of result.entries) {
        if (seenUrls.has(entry.link)) continue;
        seenUrls.add(entry.link);

        const topicSlug = classifyRssArticleStrict(
          entry.title,
          entry.description,
          feed.defaultTopic,
          feed.classificationMode
        );
        if (!topicSlug) {
          skippedOffTopic += 1;
          continue;
        }
        const topicDef = TOPIC_BY_SLUG[topicSlug];

        const cleanSummary =
          entry.description.length >= 60
            ? entry.description
            : feed.language === 'id'
            ? `Ringkasan berita terkini dari ${feed.outlet}: ${entry.title}.`
            : `Latest factual report from ${feed.outlet}: ${entry.title}.`;

        const attributionNote =
          feed.language === 'id'
            ? `Artikel ringkasan ini bersumber dari publikasi resmi ${feed.outlet} (${entry.publishedAt.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}). Untuk liputan lengkap dan kutipan asli redaksi, silakan buka tautan sumber resmi pada bagian Sumber & Referensi di bawah.`
            : `This factual news brief is sourced from ${feed.outlet} (${entry.publishedAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}). For the full original report and primary quotes, please visit the verified canonical link under Sources & References below.`;

        const body = `${cleanSummary}\n\n${attributionNote}`;
        const excerpt =
          cleanSummary.length > 220 ? cleanSummary.slice(0, 217).trimEnd() + '...' : cleanSummary;
        const wordCount = body.split(/\s+/).filter(Boolean).length;
        const slug = makeNewsSlug(feed.language, topicSlug, entry.title, entry.link);

        rowsToInsert.push({
          slug,
          title: entry.title,
          body,
          excerpt,
          categoryId: topicDef.id,
          authorName: feed.outlet,
          externalUrl: entry.link,
          wordCount,
          estimatedReadMin: Math.max(1, Math.ceil(wordCount / 185)),
          language: feed.language,
          sourceType: SourceType.LIVE_NEWS_RSS,
          referenceUrls: [`${feed.outlet} — ${entry.title}. ${entry.link}`],
          publishedAt: entry.publishedAt,
        });

        byTopic[topicSlug] = (byTopic[topicSlug] || 0) + 1;
        byLanguage[feed.language] = (byLanguage[feed.language] || 0) + 1;
      }
    }

    let purgedOldRss = 0;
    if (options.refreshExisting && rowsToInsert.length > 0) {
      const deleted = await prisma.post.deleteMany({
        where: { sourceType: SourceType.LIVE_NEWS_RSS },
      });
      purgedOldRss = deleted.count;
    }

    // Deduplicate against already stored externalUrls
    const existing = await prisma.post.findMany({
      where: {
        externalUrl: { in: rowsToInsert.map((r) => r.externalUrl) },
      },
      select: { externalUrl: true },
    });
    const existingSet = new Set(existing.map((e) => e.externalUrl).filter(Boolean));
    const freshRows = rowsToInsert.filter((r) => !existingSet.has(r.externalUrl));

    let inserted = 0;
    if (freshRows.length > 0) {
      const created = await prisma.post.createMany({
        data: freshRows,
        skipDuplicates: true,
      });
      inserted = created.count;
    }

    return {
      inserted,
      purgedOldRss,
      skippedOffTopic,
      skippedDuplicates: rowsToInsert.length - inserted,
      fetchedCandidates: rowsToInsert.length,
      reachableFeeds,
      totalFeeds: VERIFIED_NEWS_FEEDS.length,
      byTopic,
      byLanguage,
      durationMs: Date.now() - startedAt,
      syncedAt: new Date().toISOString(),
    };
  }
}

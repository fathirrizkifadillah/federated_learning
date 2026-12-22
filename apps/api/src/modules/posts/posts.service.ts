import crypto from 'crypto';
import { PostStatus, SourceType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ENV } from '../../config/env';
import { TOPIC_BY_SLUG } from '../../config/topics';
import {
  DAILY_COMMUNITY_PUBLISH_LIMIT,
  ValidatedPostInput,
} from './posts.validator';

function buildUniqueSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'article'}-${suffix}`;
}

function serializePost(p: any) {
  const authorLabel =
    p.authorName ||
    p.author?.profile?.displayName ||
    p.author?.username ||
    (p.language === 'id' ? 'Redaksi Y News' : 'Y News Editorial');

  return {
    id: p.id,
    article_id: p.id,
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt || p.body.slice(0, 180) + '...',
    summary: p.excerpt || p.body.slice(0, 180) + '...',
    body: p.body,
    content: p.body,
    category: p.category.name,
    category_slug: p.category.slug,
    subcategory: p.category.name,
    author: authorLabel,
    author_id: p.authorId || null,
    author_name: authorLabel,
    status: p.status,
    source_type: p.sourceType,
    external_url: p.externalUrl || null,
    tags: Array.isArray(p.tags) ? p.tags.map((t: any) => t.tag.name) : [],
    word_count: p.wordCount,
    wordCount: p.wordCount,
    estimated_read_min: p.estimatedReadMin,
    readingTimeMinutes: p.estimatedReadMin,
    language: p.language,
    reference_urls: p.referenceUrls,
    references: p.referenceUrls,
    published_at: p.publishedAt.toISOString(),
    publishedAt: p.publishedAt.toISOString(),
    image_url: p.images?.[0]?.imageUrl || null,
  };
}

export class PostsService {
  static async getFeed(options: {
    category?: string;
    limit?: number;
    page?: number;
    cursor?: string;
    sort?: 'latest' | 'trending';
    language?: string;
    source?: string;
    q?: string;
  }) {
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(Math.max(1, options.limit || 24), 60);
    const skip = options.cursor ? undefined : (page - 1) * limit;
    const where: any = { status: PostStatus.PUBLISHED };

    if (options.category && options.category.toLowerCase() !== 'all') {
      where.category = {
        slug: options.category.toLowerCase(),
      };
    }

    if (options.language && options.language.toLowerCase() !== 'all') {
      where.language = options.language.toLowerCase();
    }

    if (options.source) {
      const src = options.source.toLowerCase();
      if (src === 'news') {
        where.sourceType = SourceType.LIVE_NEWS_RSS;
      } else if (src === 'community') {
        where.sourceType = SourceType.COMMUNITY_AUTHORED;
      } else if (src === 'editorial') {
        where.sourceType = { in: [SourceType.EDITORIAL_ORIGINAL, SourceType.EXTERNAL_BENCHMARK] };
      }
    }

    if (options.q && options.q.trim().length >= 2) {
      const term = options.q.trim();
      where.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { excerpt: { contains: term, mode: 'insensitive' } },
        { authorName: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [total, posts] = await Promise.all([
      prisma.post.count({ where }),
      prisma.post.findMany({
        where,
        take: limit,
        ...(skip !== undefined ? { skip } : {}),
        ...(options.cursor ? { skip: 1, cursor: { id: options.cursor } } : {}),
        orderBy: { publishedAt: 'desc' },
        include: {
          category: true,
          author: { select: { username: true, profile: { select: { displayName: true } } } },
          tags: { include: { tag: true } },
          images: { take: 1 },
        },
      }),
    ]);

    return {
      total,
      items: posts.map(serializePost),
      nextCursor: null as string | null,
    };
  }

  static async getPostBySlug(slug: string, requesterId?: string) {
    const post = await prisma.post.findUnique({
      where: { slug },
      include: {
        category: true,
        author: { select: { id: true, username: true, profile: { select: { displayName: true } } } },
        tags: { include: { tag: true } },
        images: true,
      },
    });

    if (!post) {
      throw { statusCode: 404, code: 'POST_NOT_FOUND', message: 'Article not found.' };
    }
    if (post.status === PostStatus.DRAFT && post.authorId !== requesterId) {
      throw { statusCode: 404, code: 'POST_NOT_FOUND', message: 'Article not found.' };
    }

    return {
      ...serializePost(post),
      images: post.images.map((img) => ({
        image_url: img.imageUrl,
        license: img.license,
        attribution: img.attribution,
      })),
    };
  }

  static async getCandidates(limit: number = 100, language?: string) {
    const where: any = { status: PostStatus.PUBLISHED };
    if (language && language.toLowerCase() !== 'all') {
      where.language = language.toLowerCase();
    }

    const posts = await prisma.post.findMany({
      where,
      take: Math.min(limit, 200),
      include: {
        category: { select: { name: true, slug: true } },
        author: { select: { username: true, profile: { select: { displayName: true } } } },
      },
      orderBy: { publishedAt: 'desc' },
    });

    return posts.map(serializePost);
  }

  static async search(query: string, limit: number = 20) {
    const posts = await prisma.post.findMany({
      where: {
        status: PostStatus.PUBLISHED,
        OR: [
          { title: { contains: query, mode: 'insensitive' } },
          { excerpt: { contains: query, mode: 'insensitive' } },
          { body: { contains: query, mode: 'insensitive' } },
          { tags: { some: { tag: { name: { contains: query, mode: 'insensitive' } } } } },
        ],
      },
      take: Math.min(limit, 40),
      orderBy: { publishedAt: 'desc' },
      include: {
        category: true,
        author: { select: { username: true, profile: { select: { displayName: true } } } },
        tags: { include: { tag: true } },
        images: { take: 1 },
      },
    });

    return posts.map(serializePost);
  }

  static async getMyPosts(userId: string) {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [user, posts, publishedLast24h] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } }),
      prisma.post.findMany({
        where: { authorId: userId },
        orderBy: { createdAt: 'desc' },
        include: {
          category: true,
          author: { select: { username: true, profile: { select: { displayName: true } } } },
          tags: { include: { tag: true } },
          images: { take: 1 },
        },
      }),
      prisma.post.count({
        where: {
          authorId: userId,
          status: PostStatus.PUBLISHED,
          createdAt: { gte: since24h },
        },
      }),
    ]);

    const isAdmin =
      user?.role === 'ADMIN' ||
      (user?.email && ENV.ADMIN_EMAILS.includes(user.email.toLowerCase()));

    return {
      posts: posts.map(serializePost),
      quota: {
        usedLast24h: publishedLast24h,
        dailyLimit: isAdmin ? null : DAILY_COMMUNITY_PUBLISH_LIMIT,
        remaining: isAdmin ? null : Math.max(0, DAILY_COMMUNITY_PUBLISH_LIMIT - publishedLast24h),
        isAdmin: Boolean(isAdmin),
      },
    };
  }

  static async createCommunityPost(userId: string, input: ValidatedPostInput) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user) {
      throw { statusCode: 401, code: 'UNAUTHORIZED', message: 'User account not found.' };
    }

    const isAdmin =
      user.role === 'ADMIN' || ENV.ADMIN_EMAILS.includes(user.email.toLowerCase());

    // Serverless-safe DB rate limit: max 3 published articles per 24h for regular users
    if (!isAdmin && input.status === 'PUBLISHED') {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const recentCount = await prisma.post.count({
        where: {
          authorId: userId,
          status: PostStatus.PUBLISHED,
          createdAt: { gte: since24h },
        },
      });
      if (recentCount >= DAILY_COMMUNITY_PUBLISH_LIMIT) {
        throw {
          statusCode: 429,
          code: 'RATE_LIMIT_EXCEEDED',
          message: `Daily publish limit reached (${DAILY_COMMUNITY_PUBLISH_LIMIT} articles per 24 hours). You can still save as a Draft or try again later.`,
        };
      }
    }

    const topicDef = TOPIC_BY_SLUG[input.categorySlug];
    // Ensure category row exists
    await prisma.category.upsert({
      where: { slug: topicDef.slug },
      update: {},
      create: {
        id: topicDef.id,
        slug: topicDef.slug,
        name: topicDef.name,
        description: topicDef.description,
      },
    });

    const wordCount = input.body.split(/\s+/).filter(Boolean).length;
    const estimatedReadMin = Math.max(2, Math.ceil(wordCount / 185));
    const authorName = user.profile?.displayName || user.username;
    const slug = buildUniqueSlug(input.title);

    const created = await prisma.post.create({
      data: {
        slug,
        title: input.title,
        excerpt: input.excerpt,
        body: input.body,
        categoryId: topicDef.id,
        authorId: user.id,
        authorName,
        status: input.status === 'DRAFT' ? PostStatus.DRAFT : PostStatus.PUBLISHED,
        wordCount,
        estimatedReadMin,
        language: input.language,
        sourceType: SourceType.COMMUNITY_AUTHORED,
        referenceUrls: input.referenceUrls,
        publishedAt: new Date(),
        tags:
          input.tags.length > 0
            ? {
                create: input.tags.map((tagSlug) => ({
                  tag: {
                    connectOrCreate: {
                      where: { slug: tagSlug },
                      create: { slug: tagSlug, name: tagSlug },
                    },
                  },
                })),
              }
            : undefined,
      },
      include: {
        category: true,
        author: { select: { username: true, profile: { select: { displayName: true } } } },
        tags: { include: { tag: true } },
        images: true,
      },
    });

    return serializePost(created);
  }

  static async updateCommunityPost(
    postId: string,
    userId: string,
    input: ValidatedPostInput
  ) {
    const [existing, user] = await Promise.all([
      prisma.post.findUnique({ where: { id: postId } }),
      prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } }),
    ]);

    if (!existing) {
      throw { statusCode: 404, code: 'POST_NOT_FOUND', message: 'Article not found.' };
    }

    const isAdmin =
      user?.role === 'ADMIN' ||
      (user?.email && ENV.ADMIN_EMAILS.includes(user.email.toLowerCase()));

    if (existing.authorId !== userId && !isAdmin) {
      throw {
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'You are only allowed to edit your own articles.',
      };
    }

    const topicDef = TOPIC_BY_SLUG[input.categorySlug];
    const wordCount = input.body.split(/\s+/).filter(Boolean).length;
    const estimatedReadMin = Math.max(2, Math.ceil(wordCount / 185));

    await prisma.postTag.deleteMany({ where: { postId: existing.id } });

    const updated = await prisma.post.update({
      where: { id: existing.id },
      data: {
        title: input.title,
        excerpt: input.excerpt,
        body: input.body,
        categoryId: topicDef.id,
        language: input.language,
        status: input.status === 'DRAFT' ? PostStatus.DRAFT : PostStatus.PUBLISHED,
        referenceUrls: input.referenceUrls,
        wordCount,
        estimatedReadMin,
        tags:
          input.tags.length > 0
            ? {
                create: input.tags.map((tagSlug) => ({
                  tag: {
                    connectOrCreate: {
                      where: { slug: tagSlug },
                      create: { slug: tagSlug, name: tagSlug },
                    },
                  },
                })),
              }
            : undefined,
      },
      include: {
        category: true,
        author: { select: { username: true, profile: { select: { displayName: true } } } },
        tags: { include: { tag: true } },
        images: true,
      },
    });

    return serializePost(updated);
  }

  static async deleteCommunityPost(postId: string, userId: string) {
    const [existing, user] = await Promise.all([
      prisma.post.findUnique({ where: { id: postId } }),
      prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } }),
    ]);

    if (!existing) {
      throw { statusCode: 404, code: 'POST_NOT_FOUND', message: 'Article not found.' };
    }

    const isAdmin =
      user?.role === 'ADMIN' ||
      (user?.email && ENV.ADMIN_EMAILS.includes(user.email.toLowerCase()));

    if (existing.authorId !== userId && !isAdmin) {
      throw {
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'You are only allowed to delete your own articles.',
      };
    }

    await prisma.post.delete({ where: { id: existing.id } });
    return { deleted: true, id: existing.id };
  }
}

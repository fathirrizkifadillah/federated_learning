import { PrismaClient, SourceType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { TOPICS, TOPIC_SLUGS } from '../src/config/topics';

const prisma = new PrismaClient();

interface RealCorpusArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  categoryId: string;
  authorName?: string;
  language: 'id' | 'en';
  wordCount: number;
  estimatedReadMin: number;
  sourceType: 'EDITORIAL_ORIGINAL' | 'EXTERNAL_BENCHMARK';
  referenceUrls: string[];
  publishedAt: string;
}

function buildInitialTopicBilingualWeights() {
  const latentDim = 16;
  const numCats = TOPIC_SLUGS.length; // 9
  const categoryWeights: number[][] = [];
  for (let c = 0; c < numCats; c++) {
    const row: number[] = [];
    for (let d = 0; d < latentDim; d++) {
      const inBand =
        c < 8
          ? Math.floor(d / 2) === c
            ? 0.34
            : 0.04
          : d % 3 === c % 3
          ? 0.24
          : 0.04;
      const harmonic = Math.sin((c + 1) * (d + 1) * 0.7) * 0.07;
      row.push(Number((inBand + harmonic).toFixed(5)));
    }
    categoryWeights.push(row);
  }

  const languageWeights: number[][] = [];
  for (let l = 0; l < 2; l++) {
    const row: number[] = [];
    for (let d = 0; d < latentDim; d++) {
      const inHalf = d % 2 === l ? 0.32 : 0.05;
      const harmonic = Math.cos((l + 1) * (d + 1) * 0.6) * 0.06;
      row.push(Number((inHalf + harmonic).toFixed(5)));
    }
    languageWeights.push(row);
  }

  return {
    categories: [...TOPIC_SLUGS],
    languages: ['id', 'en'],
    latentDim,
    categoryWeights,
    categoryBias: Array(numCats).fill(0.0),
    languageWeights,
    languageBias: [0.0, 0.0],
  };
}

async function ensureGlobalModelAndReviewerAccount() {
  const existingModel = await prisma.federatedGlobalModel.findUnique({
    where: { id: 'global-active' },
  });

  if (!existingModel) {
    await prisma.federatedGlobalModel.create({
      data: {
        id: 'global-active',
        roundNumber: 1,
        strategy: 'MaskedFedProx-9Topic-Bilingual',
        proximalMu: 0.01,
        weightsJson: JSON.stringify(buildInitialTopicBilingualWeights()),
        totalUpdates: 0,
        lastGlobalLoss: 0.4611,
      },
    });
    console.log('Initialized 9-Topic Bilingual FederatedGlobalModel.');
  } else {
    // Seamlessly upgrade older topic weights -> 9-topic weights while keeping existing learned rows
    const parsed = JSON.parse(existingModel.weightsJson || '{}');
    if (!Array.isArray(parsed.categoryWeights) || parsed.categoryWeights.length < TOPIC_SLUGS.length) {
      const prevCount = Array.isArray(parsed.categoryWeights) ? parsed.categoryWeights.length : 0;
      const fresh = buildInitialTopicBilingualWeights();
      const mergedWeights = fresh.categoryWeights.map((row, idx) =>
        Array.isArray(parsed.categoryWeights?.[idx]) && parsed.categoryWeights[idx].length === 16
          ? parsed.categoryWeights[idx]
          : row
      );
      const mergedBias = fresh.categoryBias.map((b, idx) =>
        typeof parsed.categoryBias?.[idx] === 'number' ? parsed.categoryBias[idx] : b
      );
      await prisma.federatedGlobalModel.update({
        where: { id: 'global-active' },
        data: {
          strategy: 'MaskedFedProx-9Topic-Bilingual',
          weightsJson: JSON.stringify({
            ...fresh,
            categoryWeights: mergedWeights,
            categoryBias: mergedBias,
            languageWeights: parsed.languageWeights || fresh.languageWeights,
            languageBias: parsed.languageBias || fresh.languageBias,
          }),
        },
      });
      console.log(`Upgraded existing FederatedGlobalModel from ${prevCount} -> ${TOPIC_SLUGS.length} topics (preserving prior learned rows).`);
    }
  }

  const reviewerEmail = 'reviewer@ynews.demo';
  const existingReviewer = await prisma.user.findUnique({
    where: { email: reviewerEmail },
  });
  if (!existingReviewer) {
    const passwordHash = await bcrypt.hash('Reviewer123!', 10);
    await prisma.user.create({
      data: {
        email: reviewerEmail,
        username: 'reviewer',
        role: 'USER',
        passwordHash,
        profile: {
          create: {
            displayName: 'Portfolio Reviewer',
            bio: 'Demo account for evaluating Y News on-device Federated Learning, publishing & E2EE sync.',
            onboardingCompleted: true,
          },
        },
      },
    });
    console.log('Created portfolio reviewer account (reviewer@ynews.demo).');
  }
}

async function main() {
  console.log('--- Seeding Y News 9-Topic Bilingual Platform ---');

  // 1. Upsert all 9 canonical editorial categories
  for (const cat of TOPICS) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, description: cat.description },
      create: {
        id: cat.id,
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
      },
    });
  }
  console.log(`Ensured all ${TOPICS.length} editorial categories.`);

  // 2. Ensure 8-topic global FL model + reviewer demo account
  await ensureGlobalModelAndReviewerAccount();

  // 3. Load base verified gzipped corpus (non-destructive: NEVER deletes LIVE_NEWS_RSS or COMMUNITY_AUTHORED!)
  const corpusGzPath = path.resolve(__dirname, './real-articles-corpus.json.gz');
  if (!fs.existsSync(corpusGzPath)) {
    console.log('No local real-articles-corpus.json.gz found; skipping base corpus bulk insert.');
    return;
  }

  const existingRealCount = await prisma.post.count({
    where: { sourceType: { in: [SourceType.EDITORIAL_ORIGINAL, SourceType.EXTERNAL_BENCHMARK] } },
  });

  const rawJson = zlib.gunzipSync(fs.readFileSync(corpusGzPath)).toString('utf-8');
  const articles: RealCorpusArticle[] = JSON.parse(rawJson);

  if (existingRealCount >= articles.length) {
    console.log(`Catalog already holds ${existingRealCount} verified editorial/knowledge posts. Fast-path complete!`);
    return;
  }

  const CHUNK = 400;
  for (let i = 0; i < articles.length; i += CHUNK) {
    const batch = articles.slice(i, i + CHUNK).map((art) => ({
      id: art.id,
      slug: art.slug,
      title: art.title,
      body: art.body,
      excerpt: art.excerpt,
      categoryId: art.categoryId,
      authorName:
        art.authorName ||
        (art.sourceType === 'EDITORIAL_ORIGINAL'
          ? art.language === 'id'
            ? 'Redaksi Y News'
            : 'Y News Editorial'
          : art.language === 'id'
          ? 'Wikipedia Indonesia (CC BY-SA 4.0)'
          : 'Wikipedia (CC BY-SA 4.0)'),
      wordCount: art.wordCount,
      estimatedReadMin: art.estimatedReadMin,
      language: art.language,
      sourceType:
        art.sourceType === 'EDITORIAL_ORIGINAL'
          ? SourceType.EDITORIAL_ORIGINAL
          : SourceType.EXTERNAL_BENCHMARK,
      referenceUrls: art.referenceUrls || [],
      publishedAt: new Date(art.publishedAt),
    }));
    await prisma.post.createMany({ data: batch, skipDuplicates: true });
  }

  const totalPosts = await prisma.post.count();
  console.log(`--- Y News Seed Complete: ${totalPosts} total articles in PostgreSQL ---`);
}

main()
  .catch((e) => {
    console.error('Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

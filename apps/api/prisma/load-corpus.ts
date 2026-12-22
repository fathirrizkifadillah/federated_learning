import { PrismaClient, SourceType } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { TOPICS } from '../src/config/topics';

const prisma = new PrismaClient();

async function main() {
  const default9k = path.resolve(__dirname, '../../../scripts/data/real-articles-9000.json.gz');
  const fallback8k = path.resolve(__dirname, '../../../scripts/data/real-articles-8000.json.gz');
  const inputArg = process.argv[2] || (fs.existsSync(default9k) ? default9k : fallback8k);
  const fullPath = path.resolve(inputArg);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Corpus archive not found at ${fullPath}`);
  }

  console.log(`--- Loading Real ${TOPICS.length}-Topic Bilingual Corpus from ${path.basename(fullPath)} ---`);

  // Ensure all canonical topics exist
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

  const rawJson = zlib.gunzipSync(fs.readFileSync(fullPath)).toString('utf-8');
  const articles: any[] = JSON.parse(rawJson);
  console.log(`Parsed ${articles.length} verified articles. Bulk-inserting in chunks of 500...`);

  const CHUNK = 500;
  let totalInserted = 0;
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
    const res = await prisma.post.createMany({ data: batch, skipDuplicates: true });
    totalInserted += res.count;
    console.log(`  Batch ${Math.floor(i / CHUNK) + 1}/${Math.ceil(articles.length / CHUNK)}: +${res.count} inserted`);
  }

  const grouped = await prisma.post.groupBy({
    by: ['language', 'categoryId'],
    _count: { id: true },
  });
  const totalId = grouped.filter((g) => g.language === 'id').reduce((s, g) => s + g._count.id, 0);
  const totalEn = grouped.filter((g) => g.language === 'en').reduce((s, g) => s + g._count.id, 0);
  console.log(`\n=== Load Complete (+${totalInserted} new) ===`);
  console.log(`Total in DB: ${totalId + totalEn} (${totalId} ID + ${totalEn} EN)`);
  console.log('Per-topic counts:', grouped.map((g) => `${g.language}:${g.categoryId}=${g._count.id}`).join(', '));
}

main()
  .catch((e) => {
    console.error('Load corpus error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

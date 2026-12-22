import { prisma } from '../src/config/prisma';
import { TOPICS } from '../src/config/topics';
import { NewsService } from '../src/modules/news/news.service';

async function main() {
  console.log('--- Y News Live Real-News RSS/Atom Ingestion ---');
  // Ensure all 8 categories exist before syncing news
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

  const res = await NewsService.syncLiveNews();
  console.log('Sync Result:', JSON.stringify(res, null, 2));
}

main()
  .catch((err) => {
    console.error('Live news sync error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

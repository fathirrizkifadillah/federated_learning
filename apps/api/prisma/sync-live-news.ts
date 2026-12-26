import { prisma } from '../src/config/prisma';
import { TOPICS } from '../src/config/topics';
import { NewsService } from '../src/modules/news/news.service';

async function main() {
  const refreshExisting = process.argv.includes('--refresh');
  console.log(`--- Y News Live Real-News RSS/Atom Ingestion (refresh=${refreshExisting}) ---`);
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

  const res = await NewsService.syncLiveNews({ refreshExisting });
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

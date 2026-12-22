import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth';
import { NewsController } from './news.controller';

const router = Router();

router.get('/sources', NewsController.listSources);
router.get('/cron', NewsController.syncCron);
router.post('/sync', requireAuth, requireAdmin, NewsController.syncManual);

export default router;

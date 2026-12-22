import { Request, Response, NextFunction } from 'express';
import { ENV } from '../../config/env';
import { NewsService } from './news.service';

export class NewsController {
  static async listSources(_req: Request, res: Response, next: NextFunction) {
    try {
      const data = await NewsService.listSources();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async syncManual(_req: Request, res: Response, next: NextFunction) {
    try {
      const data = await NewsService.syncLiveNews();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async syncCron(req: Request, res: Response, next: NextFunction) {
    try {
      if (ENV.CRON_SECRET) {
        const auth = req.headers.authorization;
        if (auth !== `Bearer ${ENV.CRON_SECRET}`) {
          return res.status(401).json({
            error: 'UNAUTHORIZED_CRON',
            message: 'Invalid cron authorization token.',
          });
        }
      }
      const data = await NewsService.syncLiveNews();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

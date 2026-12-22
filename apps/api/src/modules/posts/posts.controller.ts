import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../../config/env';
import { AuthenticatedRequest } from '../../middleware/auth';
import { PostsService } from './posts.service';
import { validatePostPayload } from './posts.validator';

export class PostsController {
  static async getFeed(req: Request, res: Response, next: NextFunction) {
    try {
      const { category, limit, page, cursor, sort, language, source, q } = req.query;
      const parsedPage = page ? parseInt(page as string, 10) : 1;
      const parsedLimit = limit ? parseInt(limit as string, 10) : 24;

      const result = await PostsService.getFeed({
        category: category as string,
        limit: parsedLimit,
        page: parsedPage,
        cursor: cursor as string,
        sort: sort as 'latest' | 'trending',
        language: language as string,
        source: source as string,
        q: q as string,
      });

      res.status(200).json({
        success: true,
        data: {
          posts: result.items,
          pagination: {
            page: parsedPage,
            limit: parsedLimit,
            total: result.total,
            totalPages: Math.ceil(result.total / parsedLimit),
          },
          nextCursor: result.nextCursor,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  static async getPostBySlug(req: Request, res: Response, next: NextFunction) {
    try {
      const { slug } = req.params;
      let requesterId: string | undefined;
      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        try {
          const decoded = jwt.verify(authHeader.split(' ')[1], ENV.JWT_SECRET) as { userId: string };
          requesterId = decoded.userId;
        } catch {
          // ignore optional token
        }
      }
      const result = await PostsService.getPostBySlug(slug, requesterId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getCandidates(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 100;
      const language = req.query.language as string;
      const result = await PostsService.getCandidates(limit, language);
      res.status(200).json({
        success: true,
        data: {
          candidates: result,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  static async search(req: Request, res: Response, next: NextFunction) {
    try {
      const { q, limit } = req.query;
      if (!q || typeof q !== 'string') {
        return res.status(400).json({ error: 'QUERY_REQUIRED', message: 'Search parameter q is required.' });
      }
      const result = await PostsService.search(q, limit ? parseInt(limit as string, 10) : 20);
      res.status(200).json({
        success: true,
        data: {
          query: q,
          items: result,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  static async getMyPosts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await PostsService.getMyPosts(req.userId!);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async createPost(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const validated = validatePostPayload((req.body || {}) as Record<string, unknown>);
      const created = await PostsService.createCommunityPost(req.userId!, validated);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }

  static async updatePost(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const validated = validatePostPayload((req.body || {}) as Record<string, unknown>);
      const updated = await PostsService.updateCommunityPost(req.params.id, req.userId!, validated);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }

  static async deletePost(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await PostsService.deleteCommunityPost(req.params.id, req.userId!);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
}

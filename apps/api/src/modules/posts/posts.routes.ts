import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { PostsController } from './posts.controller';

const router = Router();

router.get('/', PostsController.getFeed);
router.get('/feed', PostsController.getFeed);
router.get('/candidates', PostsController.getCandidates);
router.get('/search', PostsController.search);
router.get('/mine', requireAuth, PostsController.getMyPosts);
router.post('/', requireAuth, PostsController.createPost);
router.put('/:id', requireAuth, PostsController.updatePost);
router.delete('/:id', requireAuth, PostsController.deletePost);
router.get('/:slug', PostsController.getPostBySlug);

export default router;

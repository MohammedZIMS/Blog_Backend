import { Router } from 'express';
import mongoose from 'mongoose';
import { CATEGORIES } from '../utils/constants.js';
import authRoutes from './auth.routes.js';
import commentRoutes from './comment.routes.js';
import postRoutes from './post.routes.js';
import uploadRoutes from './upload.routes.js';
import userRoutes from './user.routes.js';

const router = Router();

router.get('/health', (req, res) => {
  const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  res.json({
    success: true,
    message: 'InfozaTech API is healthy',
    data: {
      uptime: Math.round(process.uptime()),
      database: dbStates[mongoose.connection.readyState] || 'unknown',
      timestamp: new Date().toISOString(),
    },
  });
});

router.get('/categories', (req, res) => {
  res.json({ success: true, message: 'Categories', data: { categories: CATEGORIES } });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/uploads', uploadRoutes);
router.use('/posts', postRoutes);
router.use('/comments', commentRoutes);

export default router;

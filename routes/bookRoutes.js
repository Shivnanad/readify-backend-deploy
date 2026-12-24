import express from 'express';
import {
  getAllBooks,
  getFeaturedBooks,
  getTrendingBooks,
  getRecommendedBooks,
  searchBooks,
  getBookById,
} from '../controllers/bookController.js';
import { optionalAuth } from '../middleware/auth.js';

import reviewRoutes from './reviewRoutes.js';

const router = express.Router();
router.use('/:id/reviews', reviewRoutes);

router.get('/', getAllBooks);
router.get('/featured', getFeaturedBooks);
router.get('/trending', getTrendingBooks);
router.get('/recommended', optionalAuth, getRecommendedBooks);
router.get('/search', searchBooks);
router.get('/:id', getBookById);

export default router;


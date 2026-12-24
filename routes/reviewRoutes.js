import express from 'express';
import mongoose from 'mongoose';
import Book from '../models/Book.js';
import { protect, optionalAuth } from '../middleware/auth.js';

import Review from '../models/Review.js';

function present(review, user) {
  const votes = Object.values(review.votes || {});
  return {
    id: review._id, author: review.author, title: review.title, body: review.body,
    initials: review.author.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase(),
    rating: review.rating, date: review.updatedAt.toISOString().slice(0, 10),
    likes: votes.filter(v => v === 'like').length,
    dislikes: votes.filter(v => v === 'dislike').length,
    userVote: review.votes?.[user?._id] || null,
  };
}

const router = express.Router({ mergeParams: true });
router.use(async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id) || !await Book.exists({ _id: req.params.id })) {
      return res.status(404).json({ error: 'Book unavailable.' });
    }
    next();
  } catch (error) { next(error); }
});
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const rows = await Review.find({ book: req.params.id }).sort({ updatedAt: -1 }).lean();
    res.set('Cache-Control', 'private, no-store').json({ reviews: rows.map(row => present(row, req.user)) });
  } catch (error) { next(error); }
});
router.post('/', protect, async (req, res, next) => {
  const { rating, title, body } = req.body;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 ||
      typeof title !== 'string' || !title.trim() || title.length > 180 ||
      typeof body !== 'string' || !body.trim() || body.length > 5000) {
    return res.status(400).json({ error: 'Enter a rating, a title (up to 180 characters), and a review (up to 5000 characters).' });
  }
  try {
    const row = await Review.findOneAndUpdate({ book: req.params.id, user: req.user._id },
      { $set: { author: req.user.name, title: title.trim(), body: body.trim(), rating } },
      { upsert: true, new: true }).lean();
    res.json({ review: present(row, req.user) });
  } catch (error) { next(error); }
});
router.put('/:reviewId/vote', protect, async (req, res, next) => {
  const { vote } = req.body;
  if (!mongoose.isObjectIdOrHexString(req.params.reviewId) || ![null, 'like', 'dislike'].includes(vote)) {
    return res.status(400).json({ error: 'Invalid vote.' });
  }
  try {
    const field = 'votes.' + req.user._id;
    const update = vote ? { $set: { [field]: vote } } : { $unset: { [field]: 1 } };
    const row = await Review.findOneAndUpdate({ book: req.params.id, _id: req.params.reviewId }, update,
      { new: true, timestamps: false }).lean();
    if (!row) return res.status(404).json({ error: 'Review unavailable.' });
    res.json({ review: present(row, req.user) });
  } catch (error) { next(error); }
});
export default router;

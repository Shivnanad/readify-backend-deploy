import { catalogFilter } from '../config/editions.js';
import mongoose from 'mongoose';
import Book from '../models/Book.js';
import ReadingProgress from '../models/ReadingProgress.js';

// @desc    Get all books with optional genre filtering and pagination
// @route   GET /api/books
export const getAllBooks = async (req, res) => {
  try {
    const { genre, page = 1, limit = 50 } = req.query;
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const skip = (pageNum - 1) * limitNum;

    const filter = { ...catalogFilter };
    if (genre && genre !== 'All') {
      filter.genre = genre;
    }

    const [books, total] = await Promise.all([
      Book.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
      Book.countDocuments(filter),
    ]);

    res.json({
      books,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    console.error('Get books error:', error);
    res.status(500).json({ error: 'Failed to fetch books' });
  }
};

// @desc    Get featured books for hero carousel
// @route   GET /api/books/featured
export const getFeaturedBooks = async (req, res) => {
  try {
    const books = await Book.find({ ...catalogFilter, featured: true })
      .sort({ readerFile: -1, createdAt: -1 })
      .limit(6)
      .lean();

    res.json({ books });
  } catch (error) {
    console.error('Featured books error:', error);
    res.status(500).json({ error: 'Failed to fetch featured books' });
  }
};

// @desc    Get trending books
// @route   GET /api/books/trending
export const getTrendingBooks = async (req, res) => {
  try {
    const popular = await ReadingProgress.aggregate([
      { $group: { _id: '$book', readers: { $sum: 1 } } },
      { $lookup: { from: Book.collection.name, localField: '_id', foreignField: '_id', as: 'entry' } },
      { $match: { 'entry.published': true } },
      { $sort: { readers: -1, _id: 1 } }, { $limit: 10 },
    ]);
    const rows = await Book.find({ _id: { $in: popular.map(row => row._id) } }).lean();
    const byId = new Map(rows.map(book => [String(book._id), book]));
    const books = popular.map(row => byId.get(String(row._id))).filter(Boolean);

    res.json({ books });
  } catch (error) {
    console.error('Trending books error:', error);
    res.status(500).json({ error: 'Failed to fetch trending books' });
  }
};

// @desc    Get recommended books (personalized if logged in, else top rated)
// @route   GET /api/books/recommended
export const getRecommendedBooks = async (req, res) => {
  try {
    let books;

    if (req.user) {
      const progress = await ReadingProgress.find({ user: req.user._id })
        .populate('book', 'genre');

      const readBookIds = progress.map((p) => p.book?._id).filter(Boolean);
      const readGenres = [...new Set(progress.map((p) => p.book?.genre).filter(Boolean))];

      if (readGenres.length > 0) {
        books = await Book.find({
          genre: { $in: readGenres },
          ...catalogFilter,
          _id: { $nin: readBookIds },
        })
          .sort({ rating: -1 })
          .limit(10)
          .lean();
      }
    }

    if (!books || books.length === 0) {
      books = await Book.find(catalogFilter)
        .sort({ rating: -1 })
        .limit(10)
        .lean();
    }

    res.json({ books });
  } catch (error) {
    console.error('Recommended books error:', error);
    res.status(500).json({ error: 'Failed to fetch recommended books' });
  }
};

// @desc    Search books by keyword
// @route   GET /api/books/search (or /api/search)
export const searchBooks = async (req, res) => {
  try {
    const query = req.query.q;

    if (!query || query.trim().length === 0) {
      return res.json({ books: [], total: 0 });
    }

    const regex = new RegExp(escapeRegex(query.trim()), 'i');

    const books = await Book.find({
      ...catalogFilter,
      $or: [
        { title: { $regex: regex } },
        { author: { $regex: regex } },
        { genre: { $regex: regex } },
        { description: { $regex: regex } },
      ],
    })
      .limit(25)
      .lean();

    res.json({ books, total: books.length });
  } catch (error) {
    console.error('Search books error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
};

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Resolve a book either by MongoDB ObjectId or slug/title match.
 */
export async function findBookByIdOrSlug(idOrSlug) {
  if (!idOrSlug) return null;
  const raw = String(idOrSlug).trim();

  if (mongoose.Types.ObjectId.isValid(raw)) {
    const byId = await Book.findOne({ ...catalogFilter, _id: raw }).lean();
    if (byId) return byId;
  }

  const normalized = raw.replace(/-/g, ' ').trim();
  if (!normalized) return null;

  let book = await Book.findOne({
    ...catalogFilter,
    title: { $regex: new RegExp(`^(?:the\\s+)?${escapeRegex(normalized)}$`, 'i') },
  }).lean();
  if (book) return book;

  const tokens = normalized.split(/\s+/).filter(Boolean).map(escapeRegex);
  if (tokens.length > 0) {
    book = await Book.findOne({
    ...catalogFilter,
      title: { $regex: new RegExp(tokens.join('.*'), 'i') },
    }).lean();
  }

  return book;
}

// @desc    Get single book by ID or slug/title
// @route   GET /api/books/:id
export const getBookById = async (req, res) => {
  try {
    const book = await findBookByIdOrSlug(req.params.id);

    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }

    res.json({ book });
  } catch (error) {
    console.error('Get book by ID error:', error);
    res.status(500).json({ error: 'Failed to fetch book' });
  }
};

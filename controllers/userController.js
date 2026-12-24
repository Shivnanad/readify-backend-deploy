import bcrypt from 'bcryptjs';
import ReadingProgress from '../models/ReadingProgress.js';
import UserBookList from '../models/UserBookList.js';
import User from '../models/User.js';
import { findBookByIdOrSlug } from './bookController.js';
import { formatUserPayload } from './authController.js';

function formatReadingEntry(p) {
  return {
    id: p.book._id,
    _id: p.book._id,
    title: p.book.title,
    author: p.book.author,
    coverImage: p.book.coverImage || '',
    coverGradient: p.book.coverGradient,
    accentColor: p.book.accentColor,
    rating: p.book.rating,
    genre: p.book.genre,
    description: p.book.description,
    readerFile: p.book.readerFile,
    page: p.page,
    progress: p.progress,
    currentChapter: p.currentChapter,
    lastReadAt: p.lastReadAt,
  };
}

function formatListItems(items) {
  return items
    .filter((item) => item.book?.published)
    .map((item) => ({
      id: item._id,
      book: item.book,
      addedAt: item.createdAt,
    }));
}

async function resolveListOperation(req, res, listType, action) {
  const rawBookId = req.params.bookId || req.body?.bookId;
  if (!rawBookId) {
    return res.status(400).json({ error: 'bookId is required' });
  }

  const book = await findBookByIdOrSlug(rawBookId);
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }

  if (action === 'add') {
    const item = await UserBookList.findOneAndUpdate(
      { user: req.user._id, book: book._id, listType },
      { user: req.user._id, book: book._id, listType },
      { upsert: true, new: true }
    );
    const count = await UserBookList.countDocuments({ user: req.user._id, listType });
    return res.status(201).json({
      item,
      bookId: book._id,
      count,
      message: listType === 'LIBRARY' ? 'Added to your library' : `Added to ${listType.toLowerCase()}`,
    });
  }

  await UserBookList.findOneAndDelete({
    user: req.user._id,
    book: book._id,
    listType,
  });
  const count = await UserBookList.countDocuments({ user: req.user._id, listType });
  return res.json({
    bookId: book._id,
    count,
    message: listType === 'LIBRARY' ? 'Removed from your library' : `Removed from ${listType.toLowerCase()}`,
  });
}

// ─── Reading Progress ────────────────────────────────────────────────────────

// @desc    Get user's continue reading list
// @route   GET /api/user/reading
export const getReadingProgress = async (req, res) => {
  try {
    const progressList = await ReadingProgress.find({ user: req.user._id })
      .populate('book')
      .sort({ lastReadAt: -1 })
      .lean();

    const books = progressList.filter((p) => p.book?.published).map(formatReadingEntry);

    res.json({ books });
  } catch (error) {
    console.error('Get reading progress error:', error);
    res.status(500).json({ error: 'Failed to fetch reading progress' });
  }
};

// @desc    Update or start reading progress
// @route   POST /api/user/reading
export const updateReadingProgress = async (req, res) => {
  try {
    const { bookId, progress, currentChapter } = req.body;

    if (!bookId) {
      return res.status(400).json({ error: 'bookId is required' });
    }

    const book = await findBookByIdOrSlug(bookId);
    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }

    const updated = await ReadingProgress.findOneAndUpdate(
      { user: req.user._id, book: book._id },
      {
        $set: {
          ...(Number.isSafeInteger(req.body.page) && req.body.page > 0 && { page: req.body.page }),
          ...(progress !== undefined && { progress: Math.min(100, Math.max(0, Number(progress))) }),
          ...(currentChapter && { currentChapter }),
          lastReadAt: new Date(),
        },
      },
      { upsert: true, new: true, runValidators: true }
    ).populate('book');

    res.json({ progress: updated });
  } catch (error) {
    console.error('Update reading progress error:', error);
    res.status(500).json({ error: 'Failed to update reading progress' });
  }
};

// ─── My Library Management ───────────────────────────────────────────────────

// @desc    Get user's personal library
// @route   GET /api/user/library
export const getLibrary = async (req, res) => {
  try {
    const items = await UserBookList.find({
      user: req.user._id,
      listType: 'LIBRARY',
    })
      .populate('book')
      .sort({ createdAt: -1 })
      .lean();

    const validItems = formatListItems(items);

    res.json({
      items: validItems,
      count: validItems.length,
    });
  } catch (error) {
    console.error('Get library error:', error);
    res.status(500).json({ error: 'Failed to fetch library' });
  }
};

// @desc    Add book to user's library
// @route   POST /api/user/library
export const addToLibrary = async (req, res) => {
  try {
    return await resolveListOperation(req, res, 'LIBRARY', 'add');
  } catch (error) {
    console.error('Add to library error:', error);
    res.status(500).json({ error: 'Failed to add to library' });
  }
};

// @desc    Remove book from user's library
// @route   DELETE /api/user/library/:bookId
export const removeFromLibrary = async (req, res) => {
  try {
    return await resolveListOperation(req, res, 'LIBRARY', 'remove');
  } catch (error) {
    console.error('Remove from library error:', error);
    res.status(500).json({ error: 'Failed to remove from library' });
  }
};

// ─── Cart Management (Legacy / Compatibility) ─────────────────────────────────

// @desc    Get user's cart
// @route   GET /api/user/cart
export const getCart = async (req, res) => {
  try {
    const items = await UserBookList.find({
      user: req.user._id,
      listType: 'CART',
    })
      .populate('book')
      .sort({ createdAt: -1 })
      .lean();

    const validItems = formatListItems(items);

    res.json({
      items: validItems,
      count: validItems.length,
    });
  } catch (error) {
    console.error('Get cart error:', error);
    res.status(500).json({ error: 'Failed to fetch cart' });
  }
};

// @desc    Add book to cart
// @route   POST /api/user/cart
export const addToCart = async (req, res) => {
  try {
    return await resolveListOperation(req, res, 'CART', 'add');
  } catch (error) {
    console.error('Add to cart error:', error);
    res.status(500).json({ error: 'Failed to add to cart' });
  }
};

// @desc    Remove book from cart
// @route   DELETE /api/user/cart (and DELETE /api/user/cart/:bookId)
export const removeFromCart = async (req, res) => {
  try {
    return await resolveListOperation(req, res, 'CART', 'remove');
  } catch (error) {
    console.error('Remove from cart error:', error);
    res.status(500).json({ error: 'Failed to remove from cart' });
  }
};

// ─── Custom Lists (Wishlist, Favorites) ──────────────────────────────────────

// @desc    Get user's list (WISHLIST, FAVORITES)
// @route   GET /api/user/list
export const getUserList = async (req, res) => {
  try {
    const listType = req.query.type || 'WISHLIST';

    const items = await UserBookList.find({
      user: req.user._id,
      listType,
    })
      .populate('book')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      items: formatListItems(items),
    });
  } catch (error) {
    console.error('Get user list error:', error);
    res.status(500).json({ error: 'Failed to fetch list' });
  }
};

// @desc    Add book to user's list
// @route   POST /api/user/list
export const addToList = async (req, res) => {
  try {
    const { bookId, listType } = req.body;

    if (!bookId || !listType) {
      return res.status(400).json({ error: 'bookId and listType are required' });
    }

    if (!['WISHLIST', 'CART', 'FAVORITES', 'LIBRARY'].includes(listType)) {
      return res.status(400).json({ error: 'Invalid listType' });
    }

    return await resolveListOperation(req, res, listType, 'add');
  } catch (error) {
    console.error('Add to list error:', error);
    res.status(500).json({ error: 'Failed to add to list' });
  }
};

// @desc    Remove book from user's list
// @route   DELETE /api/user/list
export const removeFromList = async (req, res) => {
  try {
    const listType = req.query?.type || req.body?.listType || 'WISHLIST';
    return await resolveListOperation(req, res, listType, 'remove');
  } catch (error) {
    console.error('Remove from list error:', error);
    res.status(500).json({ error: 'Failed to remove from list' });
  }
};

// ─── User Profile & Preferences ──────────────────────────────────────────────

// @desc    Get full user profile, stats, and shelves
// @route   GET /api/user/profile
export const getProfile = async (req, res) => {
  try {
    const [user, progressList, listEntries] = await Promise.all([
      User.findById(req.user._id).lean(),
      ReadingProgress.find({ user: req.user._id }).populate('book').sort({ lastReadAt: -1 }).lean(),
      UserBookList.find({ user: req.user._id }).populate('book').sort({ createdAt: -1 }).lean(),
    ]);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const reading = progressList.filter((p) => p.book?.published).map(formatReadingEntry);
    const library = formatListItems(listEntries.filter((i) => i.listType === 'LIBRARY'));
    const favorites = formatListItems(listEntries.filter((i) => i.listType === 'FAVORITES'));
    const wishlist = formatListItems(listEntries.filter((i) => i.listType === 'WISHLIST'));

    const completedCount = reading.filter((r) => (r.progress || 0) >= 100).length;
    const avgProgress = reading.length
      ? Math.round(reading.reduce((sum, r) => sum + (Number(r.progress) || 0), 0) / reading.length)
      : 0;

    // Aggregate genre distribution across unique saved/reading titles
    const uniqueGenreMap = new Map();
    [...reading, ...library.map((i) => i.book), ...favorites.map((i) => i.book)].forEach((b) => {
      if (!b?._id) return;
      uniqueGenreMap.set(String(b._id), b.genre || 'General');
    });
    const genreCounts = {};
    uniqueGenreMap.forEach((genre) => {
      genreCounts[genre] = (genreCounts[genre] || 0) + 1;
    });
    const totalUnique = uniqueGenreMap.size || 1;
    const genreBreakdown = Object.entries(genreCounts)
      .map(([genre, count]) => ({
        genre,
        count,
        percent: Math.round((count / totalUnique) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    res.json({
      user: formatUserPayload(user),
      stats: {
        libraryCount: library.length,
        activeReadingCount: reading.length,
        completedCount,
        favoritesCount: favorites.length,
        wishlistCount: wishlist.length,
        avgProgress,
        totalUniqueBooks: uniqueGenreMap.size,
        genreBreakdown,
      },
      reading,
      library,
      favorites,
      wishlist,
    });
  } catch (error) {
    console.error('Get user profile error:', error);
    res.status(500).json({ error: 'Failed to load profile' });
  }
};

// @desc    Update user profile details & reading goals
// @route   PUT /api/user/profile
export const updateProfile = async (req, res) => {
  try {
    const { name, avatar, bio, favoriteGenres, yearlyBookGoal } = req.body;
    const updates = {};

    if (typeof name === 'string') {
      const trimmedName = name.trim();
      if (!trimmedName) {
        return res.status(400).json({ error: 'Display name cannot be empty' });
      }
      if (trimmedName.length > 60) {
        return res.status(400).json({ error: 'Display name cannot exceed 60 characters' });
      }
      updates.name = trimmedName;
    }

    if (typeof bio === 'string') {
      updates.bio = bio.trim().slice(0, 240);
    }

    if (typeof avatar === 'string') {
      if (avatar.length > 500000) {
        return res.status(400).json({ error: 'Avatar image is too large' });
      }
      updates.avatar = avatar;
    }

    if (Array.isArray(favoriteGenres)) {
      updates.favoriteGenres = favoriteGenres
        .map((g) => String(g).trim())
        .filter(Boolean)
        .slice(0, 10);
    }

    if (yearlyBookGoal !== undefined) {
      const goalNum = Number(yearlyBookGoal);
      if (Number.isNaN(goalNum)) {
        return res.status(400).json({ error: 'Reading goal must be a valid number' });
      }
      updates.yearlyBookGoal = Math.min(365, Math.max(1, Math.round(goalNum)));
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      user: formatUserPayload(updated),
      message: 'Profile updated successfully',
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
};

// @desc    Update user password
// @route   PUT /api/user/password
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }

    const salt = await bcrypt.genSalt(12);
    user.password = await bcrypt.hash(newPassword, salt);
    user.resetDigest = undefined;
    user.resetExpires = undefined;
    user.markModified('resetDigest');
    user.markModified('resetExpires');
    await user.save();

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
};

// @desc    Delete authenticated user's account and associated data
// @route   DELETE /api/user/profile
export const deleteProfile = async (req, res) => {
  try {
    const userId = req.user._id;

    const deletedUser = await User.findByIdAndDelete(userId);
    if (!deletedUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    await Promise.all([
      ReadingProgress.deleteMany({ user: userId }),
      UserBookList.deleteMany({ user: userId }),
    ]);

    res.json({ message: 'User account and associated reading data deleted successfully' });
  } catch (error) {
    console.error('Delete user profile error:', error);
    res.status(500).json({ error: 'Failed to delete user account' });
  }
};

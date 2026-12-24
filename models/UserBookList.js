import mongoose from 'mongoose';

const UserBookListSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    book: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Book',
      required: true,
    },
    listType: {
      type: String,
      enum: ['WISHLIST', 'CART', 'FAVORITES', 'LIBRARY'],
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Ensure one entry per user-book-listType combination
UserBookListSchema.index({ user: 1, book: 1, listType: 1 }, { unique: true });

export default mongoose.models.UserBookList ||
  mongoose.model('UserBookList', UserBookListSchema);

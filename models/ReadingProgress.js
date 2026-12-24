import mongoose from 'mongoose';

const ReadingProgressSchema = new mongoose.Schema(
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
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    page: { type: Number, min: 1 },
    currentChapter: {
      type: String,
      default: 'Chapter 1',
    },
    lastReadAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Ensure one progress record per user-book pair
ReadingProgressSchema.index({ user: 1, book: 1 }, { unique: true });

export default mongoose.models.ReadingProgress ||
  mongoose.model('ReadingProgress', ReadingProgressSchema);

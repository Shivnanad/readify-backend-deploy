import mongoose from 'mongoose';

const BookSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Please provide a title'],
      trim: true,
    },
    author: {
      type: String,
      required: [true, 'Please provide an author'],
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    published: { type: Boolean, default: false, index: true },
    readerFile: String,
    pages: Number,
    coverImage: {
      type: String,
      default: '',
    },
    coverGradient: {
      type: String,
      required: true,
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    genre: {
      type: String,
      default: 'General',
      index: true,
    },
    ctaText: {
      type: String,
      default: 'Start Reading',
    },
    accentColor: {
      type: String,
      default: '#4b69f0',
    },
    featured: {
      type: Boolean,
      default: false,
      index: true,
    },
    videoSrc: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Text index for search
BookSchema.index({ title: 'text', author: 'text', description: 'text' });

export default mongoose.models.Book || mongoose.model('Book', BookSchema);

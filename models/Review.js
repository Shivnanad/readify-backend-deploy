import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  book: { type: mongoose.Schema.Types.ObjectId, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, required: true },
  author: String,
  rating: Number,
  title: String,
  body: String,
  votes: { type: Map, of: String, default: {} },
}, { timestamps: true });
schema.index({ book: 1, user: 1 }, { unique: true });
export default mongoose.models.Review || mongoose.model('Review', schema);

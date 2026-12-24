import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please provide a name'],
      trim: true,
      maxlength: [60, 'Name cannot be more than 60 characters'],
    },
    email: {
      type: String,
      required: [true, 'Please provide an email'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, 'Please provide a password'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false, // Don't return password by default
    },
    role: { type: String, enum: ['reader', 'admin'], default: 'reader' },
    sessionVersion: { type: Number, default: 0 },
    resetDigest: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    avatar: {
      type: String,
      default: '',
    },
    bio: {
      type: String,
      default: '',
      trim: true,
      maxlength: [240, 'Bio cannot be more than 240 characters'],
    },
    favoriteGenres: {
      type: [String],
      default: [],
    },
    yearlyBookGoal: {
      type: Number,
      default: 12,
      min: 1,
      max: 365,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.models.User || mongoose.model('User', UserSchema);

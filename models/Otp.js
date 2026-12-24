import mongoose from 'mongoose';

const OtpSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  },
  otp: {
    type: String,
    required: true,
  },
  purpose: {
    type: String,
    enum: ['register', 'reset-password'],
    default: 'register',
  },
  verified: {
    type: Boolean,
    default: false,
  },
  attempts: {
    type: Number,
    default: 0,
  },
  expiresAt: {
    type: Date,
    required: true,
    index: { expires: 0 }, // TTL index — MongoDB auto-deletes expired docs
  },
}, {
  timestamps: true,
});

// Only allow one active OTP per email+purpose at a time
OtpSchema.index({ email: 1, purpose: 1 });

export default mongoose.models.Otp || mongoose.model('Otp', OtpSchema);

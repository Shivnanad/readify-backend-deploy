import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { sessionSecret } from '../config/sessionSecret.js';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Otp from '../models/Otp.js';
import { sendOtpEmail } from '../utils/mailer.js';

const generateToken = (user) => {
  return jwt.sign(
    { id: user._id, version: user.sessionVersion || 0 },
    sessionSecret(),
    { expiresIn: '30d' }
  );
};

export function formatUserPayload(user) {
  return {
    id: user._id,
    role: user.role || 'reader',
    name: user.name,
    email: user.email,
    avatar: user.avatar || '',
    bio: user.bio || '',
    favoriteGenres: Array.isArray(user.favoriteGenres) ? user.favoriteGenres : [],
    yearlyBookGoal: user.yearlyBookGoal || 12,
    createdAt: user.createdAt,
  };
}

/** Generate a cryptographically random 6-digit OTP */
function generateOtp() {
  return crypto.randomInt(100000, 999999).toString();
}

// ─────────────────────────────────────────────
// @desc    Send OTP to email (for registration)
// @route   POST /api/auth/send-otp
// ─────────────────────────────────────────────
export const sendOtp = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Please provide an email address' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if user already exists
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
    }

    // Rate limit: don't allow more than 1 OTP per 60 seconds per email
    const recentOtp = await Otp.findOne({
      email: normalizedEmail,
      purpose: 'register',
      createdAt: { $gte: new Date(Date.now() - 60 * 1000) },
    });

    if (recentOtp) {
      return res.status(429).json({ error: 'OTP already sent. Please wait 60 seconds before requesting a new one.' });
    }

    // Delete any old OTPs for this email+purpose
    await Otp.deleteMany({ email: normalizedEmail, purpose: 'register' });

    // Generate and hash the OTP
    const otp = generateOtp();
    const hashedOtp = await bcrypt.hash(otp, 10);

    // Store in DB (expires in 10 minutes)
    await Otp.create({
      email: normalizedEmail,
      otp: hashedOtp,
      purpose: 'register',
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    // Send OTP via email
    const mailResult = await sendOtpEmail(normalizedEmail, otp);
    if (!mailResult?.sent && process.env.NODE_ENV === 'production') {
      return res.status(503).json({ error: 'Email verification is temporarily unavailable.' });
    }

    const response = {
      message: mailResult?.sent
        ? 'Verification code sent to your email inbox!'
        : 'Code generated. Real email requires Gmail App Password in backend/.env',
      email: normalizedEmail,
      emailSent: !!mailResult?.sent,
    };

    if (!mailResult?.sent) {
      response.devOtp = otp;
    }

    res.json(response);
  } catch (error) {
    console.error('Send OTP error:', error);
    res.status(500).json({ error: 'Failed to send OTP. Please try again.' });
  }
};

// ─────────────────────────────────────────────
// @desc    Verify OTP (doesn't create account yet)
// @route   POST /api/auth/verify-otp
// ─────────────────────────────────────────────
export const verifyOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ error: 'Please provide email and OTP' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    const otpRecord = await Otp.findOne({
      email: normalizedEmail,
      purpose: 'register',
      verified: false,
    });

    if (!otpRecord) {
      return res.status(400).json({ error: 'No OTP found for this email. Please request a new one.' });
    }

    // Check expiry
    if (otpRecord.expiresAt < new Date()) {
      await Otp.deleteOne({ _id: otpRecord._id });
      return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    }

    // Check max attempts (5)
    if (otpRecord.attempts >= 5) {
      await Otp.deleteOne({ _id: otpRecord._id });
      return res.status(400).json({ error: 'Too many failed attempts. Please request a new OTP.' });
    }

    // Verify OTP
    const isMatch = await bcrypt.compare(otp.trim(), otpRecord.otp);

    if (!isMatch) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const remaining = 5 - otpRecord.attempts;
      return res.status(400).json({
        error: `Invalid OTP. ${remaining} attempt${remaining !== 1 ? 's' : ''} remaining.`,
      });
    }

    // Mark as verified
    otpRecord.verified = true;
    await otpRecord.save();

    res.json({
      message: 'OTP verified successfully',
      verified: true,
    });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ error: 'Server error during OTP verification' });
  }
};

// ─────────────────────────────────────────────
// @desc    Register a new user (requires verified OTP)
// @route   POST /api/auth/register
// ─────────────────────────────────────────────
export const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Please provide name, email, and password' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check that OTP was verified for this email
    const verifiedOtp = await Otp.findOne({
      email: normalizedEmail,
      purpose: 'register',
      verified: true,
    });

    if (!verifiedOtp) {
      return res.status(403).json({ error: 'Email not verified. Please verify your email with an OTP first.' });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'User with this email already exists' });
    }

    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
    });

    // Clean up used OTP
    await Otp.deleteMany({ email: normalizedEmail, purpose: 'register' });

    const token = generateToken(user);

    res.status(201).json({
      message: 'User registered successfully',
      token,
      user: formatUserPayload(user),
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Server error during registration' });
  }
};

// ─────────────────────────────────────────────
// @desc    Authenticate user & get token
// @route   POST /api/auth/login
// ─────────────────────────────────────────────
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Please provide email and password' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user) {
      return res.status(401).json({ error: 'No account found with this email. Please sign up first.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password. Please try again.' });
    }

    const token = generateToken(user);

    res.json({
      message: 'Login successful',
      token,
      user: formatUserPayload(user),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login' });
  }
};

// ─────────────────────────────────────────────
// @desc    Get current user profile
// @route   GET /api/auth/me
// ─────────────────────────────────────────────
export const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      user: formatUserPayload(user),
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Server error fetching profile' });
  }
};

import { sessionSecret } from '../config/sessionSecret.js';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }

  // If no token provided
  if (!token) {
    if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEMO_FALLBACK === 'true') {
      const demoUser = await User.findOne({ email: 'demo@readify.com' });
      if (demoUser && demoUser.role !== 'admin') {
        req.user = demoUser;
        return next();
      }
    }
    return res.status(401).json({ error: 'Not authorized, please sign in' });
  }

  try {
    const decoded = jwt.verify(
      token,
      sessionSecret()
    );
    req.user = await User.findById(decoded.id).select('-password');

    if (!req.user || (decoded.version || 0) !== req.user.sessionVersion) {
      return res.status(401).json({ error: 'Please sign in again' });
    }

    next();
  } catch (err) {
    console.error('JWT Verification error:', err.message);
    return res.status(401).json({ error: 'Not authorized, token invalid or expired' });
  }
};

export const optionalAuth = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }

  if (token) {
    try {
      const decoded = jwt.verify(
        token,
        sessionSecret()
      );
      req.user = await User.findById(decoded.id).select('-password');
      if (req.user && (decoded.version || 0) !== req.user.sessionVersion) req.user = null;
    } catch {
      // Ignore token verification errors for optional auth
    }
  }

  next();
};

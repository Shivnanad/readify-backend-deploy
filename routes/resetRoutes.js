import express from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { sendOtpEmail } from '../utils/mailer.js';

const router = express.Router();
const challenges = new Map();
const lifetime = 10 * 60 * 1000;
const digest = value => crypto.createHash('sha256').update(value).digest('hex');

router.get('/challenge', (_req, res) => {
  const now = Date.now();
  for (const [id, entry] of challenges) {
    if (entry.expires <= now) challenges.delete(id);
  }
  if (challenges.size >= 2000) return res.sendStatus(429);
  const id = crypto.randomUUID();
  const a = crypto.randomInt(3, 18);
  const b = crypto.randomInt(2, 12);
  challenges.set(id, { answer: String(a + b), expires: now + lifetime });
  res.set('Cache-Control', 'no-store').json({ id, question: 'What is ' + a + ' + ' + b + '?' });
});

router.post('/request', async (req, res) => {
  const { email, id, answer } = req.body;
  const challenge = challenges.get(id);
  challenges.delete(id);
  if (!challenge || challenge.expires <= Date.now() || String(answer).trim() !== challenge.answer) {
    return res.status(400).json({ error: 'Try the new verification question.' });
  }
  if (typeof email !== 'string' || !email.trim()) return res.sendStatus(400);
  const code = crypto.randomBytes(16).toString('hex');
  const resetDigest = digest(code);
  try {
    const now = Date.now();
    const user = await User.findOneAndUpdate({
      email: email.trim().toLowerCase(),
      $or: [{ resetExpires: null }, { resetExpires: { $lte: new Date(now + lifetime - 60000) } }],
    }, { resetDigest, resetExpires: new Date(now + lifetime) });
    if (user) {
      try {
        const result = await sendOtpEmail(user.email, code, true);
        if (!result.sent) throw new Error('Mail unavailable');
      } catch {
        await User.updateOne({ _id: user._id, resetDigest }, { $unset: { resetDigest: 1, resetExpires: 1 } });
        return res.status(503).json({ error: 'Email delivery is unavailable. Please try again later.' });
      }
    }
    res.json({ message: 'If this email has an account, check your inbox for a reset code.' });
  } catch {
    res.status(500).json({ error: 'Unable to request a reset.' });
  }
});

router.post('/complete', async (req, res) => {
  const { email, code, password } = req.body;
  if (typeof email !== 'string' || typeof code !== 'string' || !/^[a-f0-9]{32}$/.test(code.trim()) ||
      typeof password !== 'string' || password.length < 6 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: 'Check the reset code and use a password of at least 6 characters and at most 72 bytes.' });
  }
  try {
    const match = { email: email.trim().toLowerCase(), resetDigest: digest(code.trim()), resetExpires: { $gt: new Date() } };
    const invalid = () => res.status(400).json({ error: 'This reset code is invalid or expired.' });
    if (!await User.exists(match)) return invalid();
    const hash = await bcrypt.hash(password, 12);
    const result = await User.updateOne({ ...match, resetExpires: { $gt: new Date() } }, {
      $set: { password: hash }, $inc: { sessionVersion: 1 }, $unset: { resetDigest: 1, resetExpires: 1 },
    });
    if (!result.modifiedCount) return invalid();
    res.json({ message: 'Password reset. Sign in with your new password.' });
  } catch {
    res.status(500).json({ error: 'Unable to reset your password.' });
  }
});

export default router;

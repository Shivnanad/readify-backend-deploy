import express from 'express';
import { sendOtp, verifyOtp, register, login, getMe } from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

import resetRoutes from './resetRoutes.js';

const router = express.Router();
router.use('/reset', resetRoutes);

router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/register', register);
router.post('/login', login);
router.get('/me', protect, getMe);

export default router;

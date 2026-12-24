import express from 'express';
import {
  getReadingProgress,
  updateReadingProgress,
  getLibrary,
  addToLibrary,
  removeFromLibrary,
  getCart,
  addToCart,
  removeFromCart,
  getUserList,
  addToList,
  removeFromList,
  getProfile,
  updateProfile,
  changePassword,
  deleteProfile,
} from '../controllers/userController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// All user routes require authentication
router.use(protect);

// User Profile & Security
router.route('/profile').get(getProfile).put(updateProfile).delete(deleteProfile);
router.put('/password', changePassword);

// My Library
router.route('/library').get(getLibrary).post(addToLibrary).delete(removeFromLibrary);
router.delete('/library/:bookId', removeFromLibrary);

// Reading progress
router.route('/reading').get(getReadingProgress).post(updateReadingProgress);

// Cart
router.route('/cart').get(getCart).post(addToCart).delete(removeFromCart);
router.delete('/cart/:bookId', removeFromCart);

// Custom lists (wishlist, favorites)
router.route('/list').get(getUserList).post(addToList).delete(removeFromList);
router.delete('/list/:bookId', removeFromList);

export default router;

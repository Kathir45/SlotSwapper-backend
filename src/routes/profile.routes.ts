import { Router } from 'express';
import { body } from 'express-validator';
import { authenticateToken } from '../middleware/auth.middleware';
import { getUserProfile, updateUserProfile } from '../controllers/profile.controller';

const router = Router();

// All routes require authentication
router.use(authenticateToken);

// GET /api/profile
router.get('/profile', getUserProfile);

// PUT /api/profile
router.put(
  '/profile',
  [
    body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
    body('email').optional().isEmail().withMessage('Invalid email format'),
    body('newPassword').optional().isLength({ min: 6 }).withMessage('New password must be at least 6 characters'),
  ],
  updateUserProfile
);

export default router;

import { Router } from 'express';
import { body } from 'express-validator';
import { authenticateToken } from '../middleware/auth.middleware';
import {
  createEvent,
  getMyEvents,
  updateEvent,
  deleteEvent,
} from '../controllers/event.controller';

const router = Router();

// All routes require authentication
router.use(authenticateToken);

// POST /api/events
router.post(
  '/',
  [
    body('title').notEmpty().withMessage('Title is required'),
    body('startTime').isISO8601().withMessage('Valid start time is required'),
    body('endTime').isISO8601().withMessage('Valid end time is required'),
  ],
  createEvent
);

// GET /api/events
router.get('/', getMyEvents);

// PUT /api/events/:id
router.put(
  '/:id',
  [
    body('title').optional().notEmpty().withMessage('Title cannot be empty'),
    body('startTime').optional().isISO8601().withMessage('Invalid start time'),
    body('endTime').optional().isISO8601().withMessage('Invalid end time'),
    body('status')
      .optional()
      .isIn(['BUSY', 'SWAPPABLE', 'SWAP_PENDING'])
      .withMessage('Invalid status'),
  ],
  updateEvent
);

// DELETE /api/events/:id
router.delete('/:id', deleteEvent);

export default router;

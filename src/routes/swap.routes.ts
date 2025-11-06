import { Router } from 'express';
import { body } from 'express-validator';
import { authenticateToken } from '../middleware/auth.middleware';
import {
  getSwappableSlots,
  createSwapRequest,
  respondToSwapRequest,
  getMySwapRequests,
  getPendingRequestsCount,
} from '../controllers/swap.controller';

const router = Router();

// All routes require authentication
router.use(authenticateToken);

// GET /api/swappable-slots
router.get('/swappable-slots', getSwappableSlots);

// GET /api/swap-requests/count
router.get('/swap-requests/count', getPendingRequestsCount);

// GET /api/swap-requests
router.get('/swap-requests', getMySwapRequests);

// POST /api/swap-request
router.post(
  '/swap-request',
  [
    body('mySlotId').notEmpty().withMessage('mySlotId is required'),
    body('theirSlotId').notEmpty().withMessage('theirSlotId is required'),
  ],
  createSwapRequest
);

// POST /api/swap-response/:requestId
router.post(
  '/swap-response/:requestId',
  [body('accept').isBoolean().withMessage('accept must be a boolean')],
  respondToSwapRequest
);

export default router;

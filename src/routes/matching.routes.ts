import { Router } from 'express';
import { AuthRequest, authenticateToken } from '../middleware/auth.middleware';
import { Response } from 'express';
import { getMatchRecommendations, getSwapSuggestions } from '../services/matching.service';

const router = Router();

// All routes require authentication
router.use(authenticateToken);

/**
 * GET /api/matches/:eventId
 * Get smart match recommendations for a specific event
 */
router.get('/:eventId', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { eventId } = req.params;
    const limit = parseInt(req.query.limit as string) || 10;

    const recommendations = await getMatchRecommendations(userId, eventId, limit);
    
    res.json({
      eventId,
      recommendations,
      count: recommendations.length,
    });
  } catch (error: any) {
    console.error('Get match recommendations error:', error);
    res.status(500).json({ error: error.message || 'Failed to get recommendations' });
  }
});

/**
 * GET /api/suggestions
 * Get general swap suggestions for the user
 */
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const limit = parseInt(req.query.limit as string) || 5;

    const suggestions = await getSwapSuggestions(userId, limit);
    
    res.json({
      suggestions,
      count: suggestions.length,
    });
  } catch (error: any) {
    console.error('Get swap suggestions error:', error);
    res.status(500).json({ error: error.message || 'Failed to get suggestions' });
  }
});

export default router;

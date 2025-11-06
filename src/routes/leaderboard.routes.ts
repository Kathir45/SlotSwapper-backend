import { Router } from 'express';
import { getTrustScoreLeaderboard } from '../services/trustScore.service';

const router = Router();

/**
 * GET /api/leaderboard
 * Get trust score leaderboard
 */
router.get('/', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 10;
    const leaderboard = await getTrustScoreLeaderboard(limit);
    res.json(leaderboard);
  } catch (error) {
    console.error('Get leaderboard error:', error);
    res.status(500).json({ error: 'Failed to get leaderboard' });
  }
});

export default router;

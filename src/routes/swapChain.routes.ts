import express from 'express';
import { authenticateToken, AuthRequest } from '../middleware/auth.middleware';
import * as swapChainService from '../services/swapChain.service';

const router = express.Router();

/**
 * GET /api/chains/potential
 * Find potential swap chains for the current user
 */
router.get('/potential', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const chains = await swapChainService.findPotentialChains(userId);
    
    res.json({
      message: 'Potential swap chains found',
      chains,
      count: chains.length
    });
  } catch (error: any) {
    console.error('Error finding potential chains:', error);
    res.status(500).json({ error: error.message || 'Failed to find potential chains' });
  }
});

/**
 * POST /api/chains
 * Create a new swap chain
 */
router.post('/', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { participants } = req.body;

    if (!participants || !Array.isArray(participants) || participants.length < 3) {
      return res.status(400).json({ error: 'Chain must have at least 3 participants' });
    }

    // Validate participant structure
    for (const p of participants) {
      if (!p.userId || !p.givesEventId || !p.receivesEventId) {
        return res.status(400).json({ 
          error: 'Each participant must have userId, givesEventId, and receivesEventId' 
        });
      }
    }

    const chain = await swapChainService.createSwapChain(participants, userId);
    
    res.status(201).json({
      message: 'Swap chain created successfully',
      chain
    });
  } catch (error: any) {
    console.error('Error creating swap chain:', error);
    res.status(400).json({ error: error.message || 'Failed to create swap chain' });
  }
});

/**
 * GET /api/chains
 * Get all swap chains for the current user
 */
router.get('/', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const chains = await swapChainService.getUserSwapChains(userId);
    
    res.json({
      message: 'Swap chains retrieved successfully',
      chains,
      count: chains.length
    });
  } catch (error: any) {
    console.error('Error getting swap chains:', error);
    res.status(500).json({ error: error.message || 'Failed to get swap chains' });
  }
});

/**
 * POST /api/chains/:id/accept
 * Accept a swap chain
 */
router.post('/:id/accept', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id } = req.params;

    const chain = await swapChainService.acceptSwapChain(id, userId);
    
    res.json({
      message: 'Swap chain accepted successfully',
      chain
    });
  } catch (error: any) {
    console.error('Error accepting swap chain:', error);
    res.status(400).json({ error: error.message || 'Failed to accept swap chain' });
  }
});

/**
 * POST /api/chains/:id/reject
 * Reject a swap chain
 */
router.post('/:id/reject', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id } = req.params;

    const chain = await swapChainService.rejectSwapChain(id, userId);
    
    res.json({
      message: 'Swap chain rejected successfully',
      chain
    });
  } catch (error: any) {
    console.error('Error rejecting swap chain:', error);
    res.status(400).json({ error: error.message || 'Failed to reject swap chain' });
  }
});

/**
 * POST /api/chains/expire-old
 * Expire old chains (admin/cron endpoint)
 */
router.post('/expire-old', authenticateToken, async (req, res) => {
  try {
    const count = await swapChainService.expireOldChains();
    
    res.json({
      message: `Expired ${count} old swap chains`,
      count
    });
  } catch (error: any) {
    console.error('Error expiring chains:', error);
    res.status(500).json({ error: error.message || 'Failed to expire chains' });
  }
});

export default router;

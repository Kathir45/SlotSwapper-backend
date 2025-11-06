import express from 'express';
import { authenticateToken, AuthRequest } from '../middleware/auth.middleware';
import * as teamService from '../services/team.service';

const router = express.Router();

/**
 * POST /api/teams
 * Create a new team
 */
router.post('/', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { name, description } = req.body;

    if (!name || name.trim().length === 0) {
      return res.status(400).json({ error: 'Team name is required' });
    }

    const team = await teamService.createTeam(name, description, userId);
    
    res.status(201).json({
      message: 'Team created successfully',
      team
    });
  } catch (error: any) {
    console.error('Error creating team:', error);
    res.status(400).json({ error: error.message || 'Failed to create team' });
  }
});

/**
 * GET /api/teams
 * Get all teams for the current user
 */
router.get('/', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const teams = await teamService.getUserTeams(userId);
    
    res.json({
      message: 'Teams retrieved successfully',
      teams
    });
  } catch (error: any) {
    console.error('Error getting teams:', error);
    res.status(500).json({ error: error.message || 'Failed to get teams' });
  }
});

/**
 * GET /api/teams/:id
 * Get team details
 */
router.get('/:id', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id } = req.params;

    const team = await teamService.getTeamDetails(id, userId);
    
    res.json({
      message: 'Team details retrieved successfully',
      team
    });
  } catch (error: any) {
    console.error('Error getting team details:', error);
    res.status(error.message.includes('not found') ? 404 : 403).json({ 
      error: error.message || 'Failed to get team details' 
    });
  }
});

/**
 * POST /api/teams/:id/members
 * Add member to team
 */
router.post('/:id/members', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id } = req.params;
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const member = await teamService.addTeamMember(id, email, userId);
    
    res.status(201).json({
      message: 'Member added successfully',
      member
    });
  } catch (error: any) {
    console.error('Error adding team member:', error);
    res.status(400).json({ error: error.message || 'Failed to add member' });
  }
});

/**
 * DELETE /api/teams/:id/members/:memberId
 * Remove member from team
 */
router.delete('/:id/members/:memberId', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id, memberId } = req.params;

    const result = await teamService.removeTeamMember(id, memberId, userId);
    
    res.json(result);
  } catch (error: any) {
    console.error('Error removing team member:', error);
    res.status(400).json({ error: error.message || 'Failed to remove member' });
  }
});

/**
 * PATCH /api/teams/:id/members/:memberId/role
 * Update member role
 */
router.patch('/:id/members/:memberId/role', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id, memberId } = req.params;
    const { role } = req.body;

    if (!role || !['OWNER', 'ADMIN', 'MEMBER'].includes(role)) {
      return res.status(400).json({ error: 'Valid role is required (OWNER, ADMIN, or MEMBER)' });
    }

    const member = await teamService.updateMemberRole(id, memberId, role, userId);
    
    res.json({
      message: 'Member role updated successfully',
      member
    });
  } catch (error: any) {
    console.error('Error updating member role:', error);
    res.status(400).json({ error: error.message || 'Failed to update role' });
  }
});

/**
 * POST /api/teams/:id/events
 * Create team event
 */
router.post('/:id/events', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id } = req.params;
    const { title, description, startTime, endTime } = req.body;

    if (!title || !startTime || !endTime) {
      return res.status(400).json({ error: 'Title, start time, and end time are required' });
    }

    const event = await teamService.createTeamEvent(
      id,
      title,
      description,
      new Date(startTime),
      new Date(endTime),
      userId
    );
    
    res.status(201).json({
      message: 'Team event created successfully',
      event
    });
  } catch (error: any) {
    console.error('Error creating team event:', error);
    res.status(400).json({ error: error.message || 'Failed to create event' });
  }
});

/**
 * GET /api/teams/:id/events
 * Get team events
 */
router.get('/:id/events', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id } = req.params;

    const events = await teamService.getTeamEvents(id, userId);
    
    res.json({
      message: 'Team events retrieved successfully',
      events
    });
  } catch (error: any) {
    console.error('Error getting team events:', error);
    res.status(403).json({ error: error.message || 'Failed to get events' });
  }
});

/**
 * DELETE /api/teams/:id/events/:eventId
 * Delete team event
 */
router.delete('/:id/events/:eventId', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { eventId } = req.params;

    const result = await teamService.deleteTeamEvent(eventId, userId);
    
    res.json(result);
  } catch (error: any) {
    console.error('Error deleting team event:', error);
    res.status(403).json({ error: error.message || 'Failed to delete event' });
  }
});

/**
 * DELETE /api/teams/:id
 * Delete team
 */
router.delete('/:id', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { id } = req.params;

    const result = await teamService.deleteTeam(id, userId);
    
    res.json(result);
  } catch (error: any) {
    console.error('Error deleting team:', error);
    res.status(403).json({ error: error.message || 'Failed to delete team' });
  }
});

export default router;

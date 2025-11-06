import { Response } from 'express';
import { validationResult } from 'express-validator';
import prisma from '../lib/prisma';
import { AuthRequest } from '../middleware/auth.middleware';
import bcrypt from 'bcryptjs';

// GET /api/profile
// Get user profile with statistics
export const getUserProfile = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    // Get user data
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Get swap statistics
    const [totalSwaps, acceptedSwaps, rejectedSwaps, pendingSwaps, totalEvents] = await Promise.all([
      // Total swap requests (both incoming and outgoing)
      prisma.swapRequest.count({
        where: {
          OR: [
            { requesterId: userId },
            { receiverId: userId },
          ],
        },
      }),
      // Accepted swaps
      prisma.swapRequest.count({
        where: {
          OR: [
            { requesterId: userId },
            { receiverId: userId },
          ],
          status: 'ACCEPTED',
        },
      }),
      // Rejected swaps
      prisma.swapRequest.count({
        where: {
          OR: [
            { requesterId: userId },
            { receiverId: userId },
          ],
          status: 'REJECTED',
        },
      }),
      // Pending swaps
      prisma.swapRequest.count({
        where: {
          OR: [
            { requesterId: userId },
            { receiverId: userId },
          ],
          status: 'PENDING',
        },
      }),
      // Total events
      prisma.event.count({
        where: { userId },
      }),
    ]);

    const successRate = totalSwaps > 0 ? ((acceptedSwaps / totalSwaps) * 100).toFixed(1) : '0';

    res.json({
      user,
      stats: {
        totalSwaps,
        acceptedSwaps,
        rejectedSwaps,
        pendingSwaps,
        successRate: parseFloat(successRate),
        totalEvents,
      },
    });
  } catch (error) {
    console.error('Get user profile error:', error);
    res.status(500).json({ error: 'Failed to fetch user profile' });
  }
};

// PUT /api/profile
// Update user profile
export const updateUserProfile = async (req: AuthRequest, res: Response) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const userId = req.userId!;
    const { name, email, currentPassword, newPassword } = req.body;

    // Get current user
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Prepare update data
    const updateData: any = {};

    if (name && name !== user.name) {
      updateData.name = name;
    }

    if (email && email !== user.email) {
      // Check if email is already taken
      const existingUser = await prisma.user.findUnique({
        where: { email },
      });

      if (existingUser && existingUser.id !== userId) {
        return res.status(400).json({ error: 'Email already in use' });
      }

      updateData.email = email;
    }

    // Handle password change
    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required to change password' });
      }

      // Verify current password
      const isPasswordValid = await bcrypt.compare(currentPassword, user.password);
      if (!isPasswordValid) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }

      // Hash new password
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      updateData.password = hashedPassword;
    }

    // Update user
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.json({
      message: 'Profile updated successfully',
      user: updatedUser,
    });
  } catch (error) {
    console.error('Update user profile error:', error);
    res.status(500).json({ error: 'Failed to update user profile' });
  }
};

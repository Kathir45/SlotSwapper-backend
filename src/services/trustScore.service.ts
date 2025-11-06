import prisma from '../lib/prisma';

/**
 * Calculate trust score based on:
 * - Swap completion rate (70% weight)
 * - Total swaps activity (20% weight)
 * - Response time/rejection ratio (10% weight)
 */
export const calculateTrustScore = async (userId: string): Promise<number> => {
  try {
    // Get user's swap statistics
    const [totalRequests, acceptedSwaps, rejectedSwaps] = await Promise.all([
      // Total swap requests (both sent and received)
      prisma.swapRequest.count({
        where: {
          OR: [{ requesterId: userId }, { receiverId: userId }],
        },
      }),
      // Accepted swaps
      prisma.swapRequest.count({
        where: {
          OR: [{ requesterId: userId }, { receiverId: userId }],
          status: 'ACCEPTED',
        },
      }),
      // Rejected swaps (as receiver)
      prisma.swapRequest.count({
        where: {
          receiverId: userId,
          status: 'REJECTED',
        },
      }),
    ]);

    if (totalRequests === 0) {
      return 100.0; // New users start with perfect score
    }

    // Calculate completion rate (70% weight)
    const completionRate = (acceptedSwaps / totalRequests) * 100;
    const completionScore = completionRate * 0.7;

    // Calculate activity bonus (20% weight)
    // More activity = higher trust (capped at 20 points)
    const activityScore = Math.min((totalRequests / 10) * 20, 20);

    // Calculate rejection penalty (10% weight)
    // High rejection rate reduces score
    const rejectionRate = totalRequests > 0 ? (rejectedSwaps / totalRequests) : 0;
    const rejectionPenalty = rejectionRate * 10;

    // Final score
    let trustScore = completionScore + activityScore - rejectionPenalty;

    // Ensure score is between 0 and 100
    trustScore = Math.max(0, Math.min(100, trustScore));

    return Math.round(trustScore * 10) / 10; // Round to 1 decimal
  } catch (error) {
    console.error('Error calculating trust score:', error);
    return 100.0; // Return default on error
  }
};

/**
 * Update user's trust score in database
 */
export const updateUserTrustScore = async (userId: string): Promise<void> => {
  try {
    const trustScore = await calculateTrustScore(userId);

    // Get swap counts
    const [totalSwaps, completedSwaps] = await Promise.all([
      prisma.swapRequest.count({
        where: {
          OR: [{ requesterId: userId }, { receiverId: userId }],
        },
      }),
      prisma.swapRequest.count({
        where: {
          OR: [{ requesterId: userId }, { receiverId: userId }],
          status: 'ACCEPTED',
        },
      }),
    ]);

    await prisma.user.update({
      where: { id: userId },
      data: {
        trustScore,
        totalSwaps,
        completedSwaps,
      },
    });

    console.log(`✅ Updated trust score for user ${userId}: ${trustScore}`);
  } catch (error) {
    console.error('Error updating trust score:', error);
  }
};

/**
 * Get trust score level badge
 */
export const getTrustLevel = (score: number): {
  level: string;
  color: string;
  icon: string;
} => {
  if (score >= 90) {
    return { level: 'Excellent', color: '#2ecc71', icon: '⭐⭐⭐' };
  } else if (score >= 75) {
    return { level: 'Good', color: '#3498db', icon: '⭐⭐' };
  } else if (score >= 50) {
    return { level: 'Average', color: '#f39c12', icon: '⭐' };
  } else if (score >= 25) {
    return { level: 'Poor', color: '#e67e22', icon: '⚠️' };
  } else {
    return { level: 'Low', color: '#e74c3c', icon: '❌' };
  }
};

/**
 * Get leaderboard of top users by trust score
 */
export const getTrustScoreLeaderboard = async (limit: number = 10) => {
  try {
    const topUsers = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        trustScore: true,
        totalSwaps: true,
        completedSwaps: true,
      },
      where: {
        totalSwaps: {
          gt: 0, // Only users with activity
        },
      },
      orderBy: {
        trustScore: 'desc',
      },
      take: limit,
    });

    return topUsers.map((user, index) => ({
      ...user,
      rank: index + 1,
      trustLevel: getTrustLevel(user.trustScore),
    }));
  } catch (error) {
    console.error('Error getting leaderboard:', error);
    return [];
  }
};

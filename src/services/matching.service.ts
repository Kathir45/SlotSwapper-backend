import prisma from '../lib/prisma';

interface MatchScore {
  eventId: string;
  event: any;
  score: number;
  reasons: string[];
  breakdown: {
    timeCompatibility: number;
    trustScore: number;
    swapHistory: number;
    activityLevel: number;
  };
}

/**
 * Smart Matching Algorithm
 * Scores and ranks potential swap matches based on multiple factors
 */

/**
 * Calculate time compatibility score (0-100)
 * Compares duration and time-of-day similarity
 */
function calculateTimeCompatibility(mySlot: any, theirSlot: any): number {
  const myStart = new Date(mySlot.startTime);
  const myEnd = new Date(mySlot.endTime);
  const theirStart = new Date(theirSlot.startTime);
  const theirEnd = new Date(theirSlot.endTime);

  // Duration similarity (50%)
  const myDuration = myEnd.getTime() - myStart.getTime();
  const theirDuration = theirEnd.getTime() - theirStart.getTime();
  const durationDiff = Math.abs(myDuration - theirDuration);
  const maxDuration = Math.max(myDuration, theirDuration);
  const durationScore = Math.max(0, 100 - (durationDiff / maxDuration) * 100);

  // Time-of-day similarity (50%)
  const myHour = myStart.getHours() + myStart.getMinutes() / 60;
  const theirHour = theirStart.getHours() + theirStart.getMinutes() / 60;
  const hourDiff = Math.abs(myHour - theirHour);
  const hourScore = Math.max(0, 100 - (hourDiff / 24) * 100);

  return (durationScore * 0.5 + hourScore * 0.5);
}

/**
 * Calculate trust score compatibility (0-100)
 * Prefer users with similar or higher trust scores
 */
function calculateTrustCompatibility(myTrustScore: number, theirTrustScore: number): number {
  // Higher trust scores get bonus
  const trustBonus = theirTrustScore;
  
  // Similar trust scores get compatibility bonus
  const trustDiff = Math.abs(myTrustScore - theirTrustScore);
  const similarityBonus = Math.max(0, 100 - trustDiff);
  
  return (trustBonus * 0.7 + similarityBonus * 0.3);
}

/**
 * Calculate swap history score (0-100)
 * Rewards users with successful swap history
 */
function calculateSwapHistoryScore(user: any): number {
  const { totalSwaps = 0, completedSwaps = 0 } = user;
  
  if (totalSwaps === 0) return 50; // Neutral for new users
  
  const successRate = (completedSwaps / totalSwaps) * 100;
  const activityBonus = Math.min(30, totalSwaps * 2); // Up to 30 points for activity
  
  return Math.min(100, successRate * 0.7 + activityBonus);
}

/**
 * Calculate activity level score (0-100)
 * Recent activity gets higher scores
 */
function calculateActivityScore(user: any): number {
  const { createdAt, updatedAt, totalSwaps = 0 } = user;
  
  const now = new Date();
  const lastActivity = new Date(updatedAt);
  const daysSinceActivity = (now.getTime() - lastActivity.getTime()) / (1000 * 60 * 60 * 24);
  
  // Recent activity bonus (last 7 days = 100, decreases over time)
  const recencyScore = Math.max(0, 100 - (daysSinceActivity / 30) * 100);
  
  // Total activity bonus
  const activityScore = Math.min(100, totalSwaps * 10);
  
  return (recencyScore * 0.6 + activityScore * 0.4);
}

/**
 * Get match recommendations for a specific event
 */
export async function getMatchRecommendations(
  userId: string,
  eventId: string,
  limit: number = 10
): Promise<MatchScore[]> {
  try {
    // Get the user's event
    const myEvent = await prisma.event.findUnique({
      where: { id: eventId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            trustScore: true,
            totalSwaps: true,
            completedSwaps: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!myEvent || myEvent.userId !== userId) {
      throw new Error('Event not found or unauthorized');
    }

    if (myEvent.status !== 'SWAPPABLE') {
      throw new Error('Event must be in SWAPPABLE status');
    }

    // Get all swappable events from other users
    const potentialMatches = await prisma.event.findMany({
      where: {
        status: 'SWAPPABLE',
        userId: { not: userId },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            trustScore: true,
            totalSwaps: true,
            completedSwaps: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    // Score each potential match
    const scoredMatches: MatchScore[] = potentialMatches.map((theirEvent) => {
      const reasons: string[] = [];
      
      // Calculate individual scores
      const timeScore = calculateTimeCompatibility(myEvent, theirEvent);
      const trustScore = calculateTrustCompatibility(
        myEvent.user.trustScore || 100,
        theirEvent.user.trustScore || 100
      );
      const historyScore = calculateSwapHistoryScore(theirEvent.user);
      const activityScore = calculateActivityScore(theirEvent.user);

      // Weighted total score
      const totalScore =
        timeScore * 0.35 +        // 35% time compatibility
        trustScore * 0.30 +       // 30% trust score
        historyScore * 0.20 +     // 20% swap history
        activityScore * 0.15;     // 15% activity level

      // Generate reasons for the match
      if (timeScore > 80) {
        reasons.push('⏰ Very similar time slot');
      } else if (timeScore > 60) {
        reasons.push('⏰ Compatible time slot');
      }

      if (theirEvent.user.trustScore && theirEvent.user.trustScore >= 90) {
        reasons.push('⭐ Excellent trust score');
      } else if (theirEvent.user.trustScore && theirEvent.user.trustScore >= 75) {
        reasons.push('✓ Good trust score');
      }

      if (historyScore > 80) {
        reasons.push('📈 Reliable swap history');
      }

      if (activityScore > 70) {
        reasons.push('🔥 Active user');
      }

      const durationMinutes = (new Date(theirEvent.endTime).getTime() - new Date(theirEvent.startTime).getTime()) / (1000 * 60);
      const myDurationMinutes = (new Date(myEvent.endTime).getTime() - new Date(myEvent.startTime).getTime()) / (1000 * 60);
      
      if (Math.abs(durationMinutes - myDurationMinutes) <= 30) {
        reasons.push('⏱️ Same duration');
      }

      return {
        eventId: theirEvent.id,
        event: theirEvent,
        score: Math.round(totalScore * 10) / 10,
        reasons,
        breakdown: {
          timeCompatibility: Math.round(timeScore * 10) / 10,
          trustScore: Math.round(trustScore * 10) / 10,
          swapHistory: Math.round(historyScore * 10) / 10,
          activityLevel: Math.round(activityScore * 10) / 10,
        },
      };
    });

    // Sort by score (highest first) and limit results
    return scoredMatches
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  } catch (error) {
    console.error('Get match recommendations error:', error);
    throw error;
  }
}

/**
 * Get general swap suggestions for a user
 * Returns best matches across all their swappable events
 */
export async function getSwapSuggestions(
  userId: string,
  limit: number = 5
): Promise<any[]> {
  try {
    // Get all swappable events for the user
    const myEvents = await prisma.event.findMany({
      where: {
        userId,
        status: 'SWAPPABLE',
      },
      include: {
        user: {
          select: {
            trustScore: true,
            totalSwaps: true,
            completedSwaps: true,
          },
        },
      },
    });

    if (myEvents.length === 0) {
      return [];
    }

    // Get recommendations for each event and aggregate
    const allRecommendations: any[] = [];

    for (const myEvent of myEvents) {
      const recommendations = await getMatchRecommendations(userId, myEvent.id, 3);
      
      recommendations.forEach((rec) => {
        allRecommendations.push({
          ...rec,
          forEvent: {
            id: myEvent.id,
            title: myEvent.title,
            startTime: myEvent.startTime,
            endTime: myEvent.endTime,
          },
        });
      });
    }

    // Sort by score and remove duplicates (keep highest scored)
    const uniqueRecommendations = new Map();
    
    allRecommendations.forEach((rec) => {
      const existing = uniqueRecommendations.get(rec.eventId);
      if (!existing || rec.score > existing.score) {
        uniqueRecommendations.set(rec.eventId, rec);
      }
    });

    return Array.from(uniqueRecommendations.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  } catch (error) {
    console.error('Get swap suggestions error:', error);
    throw error;
  }
}

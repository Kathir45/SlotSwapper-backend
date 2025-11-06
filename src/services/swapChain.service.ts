import { PrismaClient, SwapChainStatus } from '@prisma/client';

const prisma = new PrismaClient();

interface ChainNode {
  userId: string;
  givesEventId: string;
  receivesEventId: string;
}

interface SwapChainProposal {
  participants: ChainNode[];
  isValid: boolean;
  reason?: string;
}

/**
 * Find potential swap chains by analyzing the swap request graph
 * Uses depth-first search to find cycles in the directed graph
 */
export const findPotentialChains = async (userId: string): Promise<SwapChainProposal[]> => {
  try {
    // Get all pending swap requests involving this user
    const userRequests = await prisma.swapRequest.findMany({
      where: {
        status: 'PENDING',
        OR: [
          { requesterId: userId },
          { receiverId: userId }
        ]
      },
      include: {
        requester: true,
        receiver: true,
        mySlot: true,
        theirSlot: true
      }
    });

    if (userRequests.length === 0) {
      return [];
    }

    // Build adjacency list for the swap request graph
    // Edge A->B means A wants B's slot
    const graph = new Map<string, Array<{ wantsFrom: string; givesEventId: string; receivesEventId: string }>>();
    
    for (const req of userRequests) {
      // Requester wants receiver's slot
      if (!graph.has(req.requesterId)) {
        graph.set(req.requesterId, []);
      }
      graph.get(req.requesterId)!.push({
        wantsFrom: req.receiverId,
        givesEventId: req.mySlotId,
        receivesEventId: req.theirSlotId
      });
    }

    // Find cycles using DFS
    const chains: SwapChainProposal[] = [];
    const visited = new Set<string>();
    const recursionStack = new Set<string>();
    const currentPath: ChainNode[] = [];

    const dfs = (node: string) => {
      visited.add(node);
      recursionStack.add(node);

      const neighbors = graph.get(node) || [];
      
      for (const neighbor of neighbors) {
        const nextNode = neighbor.wantsFrom;
        
        // Found a cycle!
        if (recursionStack.has(nextNode)) {
          // Extract the cycle from currentPath
          const cycleStartIndex = currentPath.findIndex(p => p.userId === nextNode);
          if (cycleStartIndex >= 0) {
            const cycle = currentPath.slice(cycleStartIndex);
            
            // Add the closing edge
            cycle.push({
              userId: node,
              givesEventId: neighbor.givesEventId,
              receivesEventId: neighbor.receivesEventId
            });

            // Validate the cycle (must be 3+ participants and form complete loop)
            if (cycle.length >= 3) {
              chains.push({
                participants: cycle,
                isValid: true
              });
            }
          }
        } else if (!visited.has(nextNode)) {
          // Continue DFS
          currentPath.push({
            userId: node,
            givesEventId: neighbor.givesEventId,
            receivesEventId: neighbor.receivesEventId
          });
          dfs(nextNode);
          currentPath.pop();
        }
      }

      recursionStack.delete(node);
    };

    // Run DFS from the user's node
    if (graph.has(userId)) {
      dfs(userId);
    }

    // Validate each chain
    const validatedChains = await Promise.all(
      chains.map(chain => validateChain(chain))
    );

    return validatedChains.filter(chain => chain.isValid);
  } catch (error) {
    console.error('Error finding swap chains:', error);
    throw new Error('Failed to find swap chains');
  }
};

/**
 * Validate a potential swap chain
 */
const validateChain = async (proposal: SwapChainProposal): Promise<SwapChainProposal> => {
  try {
    const { participants } = proposal;

    // Check 1: Minimum 3 participants
    if (participants.length < 3) {
      return {
        ...proposal,
        isValid: false,
        reason: 'Chain must have at least 3 participants'
      };
    }

    // Check 2: All events exist and are swappable
    const eventIds = new Set<string>();
    participants.forEach(p => {
      eventIds.add(p.givesEventId);
      eventIds.add(p.receivesEventId);
    });

    const events = await prisma.event.findMany({
      where: {
        id: { in: Array.from(eventIds) }
      }
    });

    if (events.length !== eventIds.size) {
      return {
        ...proposal,
        isValid: false,
        reason: 'Some events in the chain no longer exist'
      };
    }

    const nonSwappable = events.filter(e => e.status !== 'SWAPPABLE');
    if (nonSwappable.length > 0) {
      return {
        ...proposal,
        isValid: false,
        reason: 'Some events in the chain are not swappable'
      };
    }

    // Check 3: No time conflicts (each person can only give and receive one slot)
    const userEventMap = new Map<string, { gives: string; receives: string }>();
    for (const p of participants) {
      if (userEventMap.has(p.userId)) {
        return {
          ...proposal,
          isValid: false,
          reason: 'Duplicate user in chain'
        };
      }
      userEventMap.set(p.userId, {
        gives: p.givesEventId,
        receives: p.receivesEventId
      });
    }

    // Check 4: Events form a valid cycle (A gives to B, B gives to C, C gives to A)
    for (let i = 0; i < participants.length; i++) {
      const current = participants[i];
      const next = participants[(i + 1) % participants.length];
      
      // Current user's "receivesEventId" should match next user's "givesEventId"
      if (current.receivesEventId !== next.givesEventId) {
        return {
          ...proposal,
          isValid: false,
          reason: 'Chain does not form a valid cycle'
        };
      }
    }

    return {
      ...proposal,
      isValid: true
    };
  } catch (error) {
    console.error('Error validating chain:', error);
    return {
      ...proposal,
      isValid: false,
      reason: 'Validation error'
    };
  }
};

/**
 * Create a swap chain proposal
 */
export const createSwapChain = async (participants: ChainNode[], initiatorId: string): Promise<any> => {
  try {
    // Validate the chain first
    const validation = await validateChain({ participants, isValid: true });
    if (!validation.isValid) {
      throw new Error(validation.reason || 'Invalid swap chain');
    }

    // Set expiration to 48 hours from now
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 48);

    // Create the swap chain
    const chain = await prisma.swapChain.create({
      data: {
        status: SwapChainStatus.PENDING,
        expiresAt,
        participants: {
          create: participants.map(p => ({
            userId: p.userId,
            givesEventId: p.givesEventId,
            receivesEventId: p.receivesEventId,
            hasAccepted: p.userId === initiatorId, // Initiator auto-accepts
            acceptedAt: p.userId === initiatorId ? new Date() : null
          }))
        }
      },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                trustScore: true
              }
            }
          }
        }
      }
    });

    // Mark all involved events as SWAP_PENDING
    const eventIds = participants.flatMap(p => [p.givesEventId, p.receivesEventId]);
    await prisma.event.updateMany({
      where: {
        id: { in: eventIds }
      },
      data: {
        status: 'SWAP_PENDING'
      }
    });

    return chain;
  } catch (error) {
    console.error('Error creating swap chain:', error);
    throw error;
  }
};

/**
 * Get swap chains for a user
 */
export const getUserSwapChains = async (userId: string) => {
  try {
    const chains = await prisma.swapChain.findMany({
      where: {
        participants: {
          some: {
            userId
          }
        },
        status: {
          in: [SwapChainStatus.PENDING, SwapChainStatus.ACCEPTED]
        }
      },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                trustScore: true
              }
            }
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    });

    return chains;
  } catch (error) {
    console.error('Error getting swap chains:', error);
    throw new Error('Failed to get swap chains');
  }
};

/**
 * Accept a swap chain (participant accepts their part)
 */
export const acceptSwapChain = async (chainId: string, userId: string) => {
  try {
    // Find the participant
    const participant = await prisma.swapChainParticipant.findFirst({
      where: {
        chainId,
        userId
      }
    });

    if (!participant) {
      throw new Error('You are not part of this swap chain');
    }

    if (participant.hasAccepted) {
      throw new Error('You have already accepted this swap chain');
    }

    // Update participant acceptance
    await prisma.swapChainParticipant.update({
      where: {
        id: participant.id
      },
      data: {
        hasAccepted: true,
        acceptedAt: new Date()
      }
    });

    // Check if all participants have accepted
    const chain = await prisma.swapChain.findUnique({
      where: { id: chainId },
      include: {
        participants: true
      }
    });

    if (!chain) {
      throw new Error('Swap chain not found');
    }

    const allAccepted = chain.participants.every(p => p.hasAccepted);

    if (allAccepted) {
      // Execute the swap chain atomically
      await executeSwapChain(chainId);
    }

    return chain;
  } catch (error) {
    console.error('Error accepting swap chain:', error);
    throw error;
  }
};

/**
 * Execute a swap chain (all participants have accepted)
 * This is an atomic operation - all swaps happen or none happen
 */
const executeSwapChain = async (chainId: string) => {
  try {
    const chain = await prisma.swapChain.findUnique({
      where: { id: chainId },
      include: {
        participants: true
      }
    });

    if (!chain) {
      throw new Error('Swap chain not found');
    }

    // Verify all accepted
    const allAccepted = chain.participants.every(p => p.hasAccepted);
    if (!allAccepted) {
      throw new Error('Not all participants have accepted');
    }

    // Execute all swaps in a transaction
    await prisma.$transaction(async (tx) => {
      // For each participant, swap the event ownership
      for (const participant of chain.participants) {
        const givesEvent = await tx.event.findUnique({
          where: { id: participant.givesEventId }
        });

        const receivesEvent = await tx.event.findUnique({
          where: { id: participant.receivesEventId }
        });

        if (!givesEvent || !receivesEvent) {
          throw new Error('Event not found in chain');
        }

        // Update the event this user receives to be owned by them
        await tx.event.update({
          where: { id: participant.receivesEventId },
          data: {
            userId: participant.userId,
            status: 'BUSY' // Mark as busy after swap
          }
        });
      }

      // Update chain status
      await tx.swapChain.update({
        where: { id: chainId },
        data: {
          status: SwapChainStatus.ACCEPTED
        }
      });

      // Update user stats for all participants
      for (const participant of chain.participants) {
        await tx.user.update({
          where: { id: participant.userId },
          data: {
            totalSwaps: { increment: 1 },
            completedSwaps: { increment: 1 }
          }
        });

        // Update trust score (increase for successful multi-party swap)
        const user = await tx.user.findUnique({
          where: { id: participant.userId }
        });

        if (user) {
          const newTrustScore = Math.min(100, user.trustScore + 2); // +2 bonus for multi-party
          await tx.user.update({
            where: { id: participant.userId },
            data: { trustScore: newTrustScore }
          });
        }
      }
    });

    return chain;
  } catch (error) {
    console.error('Error executing swap chain:', error);
    throw error;
  }
};

/**
 * Reject a swap chain
 */
export const rejectSwapChain = async (chainId: string, userId: string) => {
  try {
    // Verify user is part of the chain
    const participant = await prisma.swapChainParticipant.findFirst({
      where: {
        chainId,
        userId
      }
    });

    if (!participant) {
      throw new Error('You are not part of this swap chain');
    }

    // Update chain status
    const chain = await prisma.swapChain.update({
      where: { id: chainId },
      data: {
        status: SwapChainStatus.REJECTED
      },
      include: {
        participants: true
      }
    });

    // Release all events from SWAP_PENDING status
    const eventIds = chain.participants.flatMap(p => [p.givesEventId, p.receivesEventId]);
    await prisma.event.updateMany({
      where: {
        id: { in: eventIds }
      },
      data: {
        status: 'SWAPPABLE'
      }
    });

    return chain;
  } catch (error) {
    console.error('Error rejecting swap chain:', error);
    throw error;
  }
};

/**
 * Check and expire old chains
 */
export const expireOldChains = async () => {
  try {
    const now = new Date();

    const expiredChains = await prisma.swapChain.findMany({
      where: {
        status: SwapChainStatus.PENDING,
        expiresAt: {
          lt: now
        }
      },
      include: {
        participants: true
      }
    });

    for (const chain of expiredChains) {
      await prisma.swapChain.update({
        where: { id: chain.id },
        data: {
          status: SwapChainStatus.EXPIRED
        }
      });

      // Release events
      const eventIds = chain.participants.flatMap(p => [p.givesEventId, p.receivesEventId]);
      await prisma.event.updateMany({
        where: {
          id: { in: eventIds }
        },
        data: {
          status: 'SWAPPABLE'
        }
      });
    }

    return expiredChains.length;
  } catch (error) {
    console.error('Error expiring chains:', error);
    throw error;
  }
};

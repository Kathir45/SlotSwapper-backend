import { Response } from 'express';
import { validationResult } from 'express-validator';
import prisma from '../lib/prisma';
import { AuthRequest } from '../middleware/auth.middleware';
import { sendSwapRequestEmail, sendSwapResponseEmail } from '../services/email.service';
import { updateUserTrustScore } from '../services/trustScore.service';
import { socketService } from '../services/socket.service';

// GET /api/swappable-slots
// Returns all SWAPPABLE slots from other users (not the logged-in user)
export const getSwappableSlots = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    const swappableSlots = await prisma.event.findMany({
      where: {
        status: 'SWAPPABLE',
        userId: {
          not: userId, // Exclude current user's slots
        },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: {
        startTime: 'asc',
      },
    });

    res.json(swappableSlots);
  } catch (error) {
    console.error('Get swappable slots error:', error);
    res.status(500).json({ error: 'Failed to fetch swappable slots' });
  }
};

// GET /api/swap-requests/count
// Returns count of pending incoming swap requests
export const getPendingRequestsCount = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    const count = await prisma.swapRequest.count({
      where: {
        receiverId: userId,
        status: 'PENDING',
      },
    });

    res.json({ count });
  } catch (error) {
    console.error('Get pending requests count error:', error);
    res.status(500).json({ error: 'Failed to fetch pending requests count' });
  }
};

// GET /api/swap-requests
// Returns all swap requests (both incoming and outgoing) for the user
export const getMySwapRequests = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    // Get incoming swap requests (where user is the receiver)
    const incomingRequests = await prisma.swapRequest.findMany({
      where: {
        receiverId: userId,
      },
      include: {
        requester: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        mySlot: true,
        theirSlot: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    // Get outgoing swap requests (where user is the requester)
    const outgoingRequests = await prisma.swapRequest.findMany({
      where: {
        requesterId: userId,
      },
      include: {
        receiver: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        mySlot: true,
        theirSlot: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.json({
      incoming: incomingRequests,
      outgoing: outgoingRequests,
    });
  } catch (error) {
    console.error('Get swap requests error:', error);
    res.status(500).json({ error: 'Failed to fetch swap requests' });
  }
};

// POST /api/swap-request
// Create a new swap request
export const createSwapRequest = async (req: AuthRequest, res: Response) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const userId = req.userId!;
    const { mySlotId, theirSlotId } = req.body;

    // Fetch both slots
    const [mySlot, theirSlot] = await Promise.all([
      prisma.event.findUnique({ where: { id: mySlotId } }),
      prisma.event.findUnique({ where: { id: theirSlotId } }),
    ]);

    // Validate mySlot exists and belongs to user
    if (!mySlot) {
      return res.status(404).json({ error: 'Your slot not found' });
    }

    if (mySlot.userId !== userId) {
      return res.status(403).json({ error: 'You do not own this slot' });
    }

    // Validate mySlot is SWAPPABLE
    if (mySlot.status !== 'SWAPPABLE') {
      return res.status(400).json({
        error: 'Your slot must be in SWAPPABLE status',
      });
    }

    // Validate theirSlot exists
    if (!theirSlot) {
      return res.status(404).json({ error: 'Desired slot not found' });
    }

    // Validate theirSlot doesn't belong to user
    if (theirSlot.userId === userId) {
      return res.status(400).json({
        error: 'Cannot swap with your own slot',
      });
    }

    // Validate theirSlot is SWAPPABLE
    if (theirSlot.status !== 'SWAPPABLE') {
      return res.status(400).json({
        error: 'Desired slot is no longer available for swapping',
      });
    }

    // Create the swap request and update both slots to SWAP_PENDING in a transaction
    const result = await prisma.$transaction(async (tx: any) => {
      // Create swap request
      const swapRequest = await tx.swapRequest.create({
        data: {
          requesterId: userId,
          receiverId: theirSlot.userId,
          mySlotId,
          theirSlotId,
        },
        include: {
          requester: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          receiver: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          mySlot: true,
          theirSlot: true,
        },
      });

      // Update both slots to SWAP_PENDING
      await tx.event.update({
        where: { id: mySlotId },
        data: { status: 'SWAP_PENDING' },
      });

      await tx.event.update({
        where: { id: theirSlotId },
        data: { status: 'SWAP_PENDING' },
      });

      return swapRequest;
    });

    // Send email notification to receiver (don't await - fire and forget)
    sendSwapRequestEmail({
      recipientEmail: result.receiver.email,
      recipientName: result.receiver.name,
      requesterName: result.requester.name,
      mySlot: result.mySlot,
      theirSlot: result.theirSlot,
    }).catch(err => console.error('Email error:', err));

    // Send real-time notification to receiver
    socketService.emitSwapRequest(result.receiverId, {
      id: result.id,
      requester: result.requester,
      mySlot: result.mySlot,
      theirSlot: result.theirSlot,
      createdAt: result.createdAt,
    });

    res.status(201).json(result);
  } catch (error) {
    console.error('Create swap request error:', error);
    res.status(500).json({ error: 'Failed to create swap request' });
  }
};

// POST /api/swap-response/:requestId
// Respond to a swap request (accept or reject)
export const respondToSwapRequest = async (req: AuthRequest, res: Response) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const userId = req.userId!;
    const { requestId } = req.params;
    const { accept } = req.body;

    // Fetch the swap request
    const swapRequest = await prisma.swapRequest.findUnique({
      where: { id: requestId },
      include: {
        mySlot: true,
        theirSlot: true,
        requester: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        receiver: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!swapRequest) {
      return res.status(404).json({ error: 'Swap request not found' });
    }

    // Validate user is the receiver
    if (swapRequest.receiverId !== userId) {
      return res.status(403).json({
        error: 'You are not authorized to respond to this request',
      });
    }

    // Validate request is still pending
    if (swapRequest.status !== 'PENDING') {
      return res.status(400).json({
        error: `This request has already been ${swapRequest.status.toLowerCase()}`,
      });
    }

    if (accept) {
      // ACCEPT: Swap the owners and set both slots to BUSY
      const result = await prisma.$transaction(async (tx: any) => {
        // Update swap request status
        const updatedRequest = await tx.swapRequest.update({
          where: { id: requestId },
          data: { status: 'ACCEPTED' },
        });

        // Swap the userId (owner) of the two slots
        // mySlot (requester's slot) goes to receiver
        await tx.event.update({
          where: { id: swapRequest.mySlotId },
          data: {
            userId: swapRequest.receiverId,
            status: 'BUSY',
          },
        });

        // theirSlot (receiver's slot) goes to requester
        await tx.event.update({
          where: { id: swapRequest.theirSlotId },
          data: {
            userId: swapRequest.requesterId,
            status: 'BUSY',
          },
        });

        return updatedRequest;
      });

      // Send email notification to requester
      sendSwapResponseEmail({
        recipientEmail: swapRequest.requester.email,
        recipientName: swapRequest.requester.name,
        responderName: swapRequest.receiver.name,
        accepted: true,
        mySlot: swapRequest.mySlot,
        theirSlot: swapRequest.theirSlot,
      }).catch(err => console.error('Email error:', err));

      // Send real-time notification to requester
      socketService.emitSwapResponse(swapRequest.requesterId, {
        id: result.id,
        accepted: true,
        responder: swapRequest.receiver,
        mySlot: swapRequest.mySlot,
        theirSlot: swapRequest.theirSlot,
      });

      // Update trust scores for both users
      updateUserTrustScore(swapRequest.requesterId).catch(err => console.error('Trust score update error:', err));
      updateUserTrustScore(swapRequest.receiverId).catch(err => console.error('Trust score update error:', err));

      res.json({
        message: 'Swap accepted successfully',
        swapRequest: result,
      });
    } else {
      // REJECT: Set swap request to REJECTED and both slots back to SWAPPABLE
      const result = await prisma.$transaction(async (tx: any) => {
        // Update swap request status
        const updatedRequest = await tx.swapRequest.update({
          where: { id: requestId },
          data: { status: 'REJECTED' },
        });

        // Set both slots back to SWAPPABLE
        await tx.event.update({
          where: { id: swapRequest.mySlotId },
          data: { status: 'SWAPPABLE' },
        });

        await tx.event.update({
          where: { id: swapRequest.theirSlotId },
          data: { status: 'SWAPPABLE' },
        });

        return updatedRequest;
      });

      // Send email notification to requester
      sendSwapResponseEmail({
        recipientEmail: swapRequest.requester.email,
        recipientName: swapRequest.requester.name,
        responderName: swapRequest.receiver.name,
        accepted: false,
        mySlot: swapRequest.mySlot,
        theirSlot: swapRequest.theirSlot,
      }).catch(err => console.error('Email error:', err));

      // Send real-time notification to requester
      socketService.emitSwapResponse(swapRequest.requesterId, {
        id: result.id,
        accepted: false,
        responder: swapRequest.receiver,
        mySlot: swapRequest.mySlot,
        theirSlot: swapRequest.theirSlot,
      });

      // Update trust scores for both users
      updateUserTrustScore(swapRequest.requesterId).catch(err => console.error('Trust score update error:', err));
      updateUserTrustScore(swapRequest.receiverId).catch(err => console.error('Trust score update error:', err));

      res.json({
        message: 'Swap rejected',
        swapRequest: result,
      });
    }
  } catch (error) {
    console.error('Respond to swap request error:', error);
    res.status(500).json({ error: 'Failed to respond to swap request' });
  }
};

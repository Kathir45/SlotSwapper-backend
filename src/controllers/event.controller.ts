import { Response } from 'express';
import { validationResult } from 'express-validator';
import prisma from '../lib/prisma';
import { AuthRequest } from '../middleware/auth.middleware';

export const createEvent = async (req: AuthRequest, res: Response) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { title, startTime, endTime } = req.body;
    const userId = req.userId!;

    // Validate that endTime is after startTime
    if (new Date(endTime) <= new Date(startTime)) {
      return res.status(400).json({ error: 'End time must be after start time' });
    }

    const event = await prisma.event.create({
      data: {
        title,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        userId,
      },
    });

    res.status(201).json(event);
  } catch (error) {
    console.error('Create event error:', error);
    res.status(500).json({ error: 'Failed to create event' });
  }
};

export const getMyEvents = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    const events = await prisma.event.findMany({
      where: { userId },
      orderBy: { startTime: 'asc' },
    });

    res.json(events);
  } catch (error) {
    console.error('Get events error:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
};

export const updateEvent = async (req: AuthRequest, res: Response) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const userId = req.userId!;
    const { title, startTime, endTime, status } = req.body;

    // Check if event exists and belongs to user
    const event = await prisma.event.findUnique({
      where: { id },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    if (event.userId !== userId) {
      return res.status(403).json({ error: 'Not authorized to update this event' });
    }

    // Prevent manual status change to SWAP_PENDING
    if (status === 'SWAP_PENDING') {
      return res.status(400).json({
        error: 'Cannot manually set status to SWAP_PENDING',
      });
    }

    // Validate times if provided
    const newStartTime = startTime ? new Date(startTime) : event.startTime;
    const newEndTime = endTime ? new Date(endTime) : event.endTime;

    if (newEndTime <= newStartTime) {
      return res.status(400).json({ error: 'End time must be after start time' });
    }

    const updatedEvent = await prisma.event.update({
      where: { id },
      data: {
        ...(title && { title }),
        ...(startTime && { startTime: new Date(startTime) }),
        ...(endTime && { endTime: new Date(endTime) }),
        ...(status && { status }),
      },
    });

    res.json(updatedEvent);
  } catch (error) {
    console.error('Update event error:', error);
    res.status(500).json({ error: 'Failed to update event' });
  }
};

export const deleteEvent = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.userId!;

    // Check if event exists and belongs to user
    const event = await prisma.event.findUnique({
      where: { id },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    if (event.userId !== userId) {
      return res.status(403).json({ error: 'Not authorized to delete this event' });
    }

    // Don't allow deletion if event is in a pending swap
    if (event.status === 'SWAP_PENDING') {
      return res.status(400).json({
        error: 'Cannot delete event while it is in a pending swap',
      });
    }

    await prisma.event.delete({
      where: { id },
    });

    res.json({ message: 'Event deleted successfully' });
  } catch (error) {
    console.error('Delete event error:', error);
    res.status(500).json({ error: 'Failed to delete event' });
  }
};

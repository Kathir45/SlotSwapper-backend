import { PrismaClient, TeamRole } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Create a new team
 */
export const createTeam = async (name: string, description: string | undefined, ownerId: string) => {
  try {
    const team = await prisma.team.create({
      data: {
        name,
        description,
        members: {
          create: {
            userId: ownerId,
            role: TeamRole.OWNER
          }
        }
      },
      include: {
        members: {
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

    return team;
  } catch (error) {
    console.error('Error creating team:', error);
    throw new Error('Failed to create team');
  }
};

/**
 * Get all teams for a user
 */
export const getUserTeams = async (userId: string) => {
  try {
    const teams = await prisma.team.findMany({
      where: {
        members: {
          some: {
            userId
          }
        }
      },
      include: {
        members: {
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
        },
        _count: {
          select: {
            members: true,
            events: true
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    });

    return teams;
  } catch (error) {
    console.error('Error getting user teams:', error);
    throw new Error('Failed to get teams');
  }
};

/**
 * Get team details
 */
export const getTeamDetails = async (teamId: string, userId: string) => {
  try {
    const team = await prisma.team.findUnique({
      where: { id: teamId },
      include: {
        members: {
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
        },
        events: {
          orderBy: {
            startTime: 'asc'
          }
        }
      }
    });

    if (!team) {
      throw new Error('Team not found');
    }

    // Check if user is a member
    const isMember = team.members.some(m => m.userId === userId);
    if (!isMember) {
      throw new Error('You are not a member of this team');
    }

    return team;
  } catch (error: any) {
    console.error('Error getting team details:', error);
    throw error;
  }
};

/**
 * Add member to team
 */
export const addTeamMember = async (teamId: string, email: string, requesterId: string) => {
  try {
    // Check if requester is admin or owner
    const requesterMembership = await prisma.teamMember.findFirst({
      where: {
        teamId,
        userId: requesterId,
        role: {
          in: [TeamRole.OWNER, TeamRole.ADMIN]
        }
      }
    });

    if (!requesterMembership) {
      throw new Error('Only team owners and admins can add members');
    }

    // Find user by email
    const user = await prisma.user.findUnique({
      where: { email }
    });

    if (!user) {
      throw new Error('User not found with that email');
    }

    // Check if already a member
    const existingMember = await prisma.teamMember.findUnique({
      where: {
        teamId_userId: {
          teamId,
          userId: user.id
        }
      }
    });

    if (existingMember) {
      throw new Error('User is already a member of this team');
    }

    // Add member
    const member = await prisma.teamMember.create({
      data: {
        teamId,
        userId: user.id,
        role: TeamRole.MEMBER
      },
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
    });

    return member;
  } catch (error: any) {
    console.error('Error adding team member:', error);
    throw error;
  }
};

/**
 * Remove member from team
 */
export const removeTeamMember = async (teamId: string, memberId: string, requesterId: string) => {
  try {
    // Check if requester is admin or owner
    const requesterMembership = await prisma.teamMember.findFirst({
      where: {
        teamId,
        userId: requesterId
      }
    });

    if (!requesterMembership) {
      throw new Error('You are not a member of this team');
    }

    // Get the member to be removed
    const memberToRemove = await prisma.teamMember.findFirst({
      where: {
        teamId,
        userId: memberId
      }
    });

    if (!memberToRemove) {
      throw new Error('Member not found in this team');
    }

    // Check permissions
    if (memberToRemove.role === TeamRole.OWNER) {
      throw new Error('Cannot remove team owner');
    }

    if (requesterMembership.role === TeamRole.MEMBER) {
      // Members can only remove themselves
      if (requesterId !== memberId) {
        throw new Error('Members can only remove themselves from the team');
      }
    }

    // Remove member
    await prisma.teamMember.delete({
      where: {
        id: memberToRemove.id
      }
    });

    return { message: 'Member removed successfully' };
  } catch (error: any) {
    console.error('Error removing team member:', error);
    throw error;
  }
};

/**
 * Update member role
 */
export const updateMemberRole = async (teamId: string, memberId: string, newRole: TeamRole, requesterId: string) => {
  try {
    // Only owner can change roles
    const requesterMembership = await prisma.teamMember.findFirst({
      where: {
        teamId,
        userId: requesterId,
        role: TeamRole.OWNER
      }
    });

    if (!requesterMembership) {
      throw new Error('Only team owner can change member roles');
    }

    // Cannot change owner role
    const memberToUpdate = await prisma.teamMember.findFirst({
      where: {
        teamId,
        userId: memberId
      }
    });

    if (!memberToUpdate) {
      throw new Error('Member not found');
    }

    if (memberToUpdate.role === TeamRole.OWNER && newRole !== TeamRole.OWNER) {
      throw new Error('Cannot change owner role');
    }

    // Update role
    const updated = await prisma.teamMember.update({
      where: {
        id: memberToUpdate.id
      },
      data: {
        role: newRole
      },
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
    });

    return updated;
  } catch (error: any) {
    console.error('Error updating member role:', error);
    throw error;
  }
};

/**
 * Create team event
 */
export const createTeamEvent = async (
  teamId: string,
  title: string,
  description: string | undefined,
  startTime: Date,
  endTime: Date,
  createdById: string
) => {
  try {
    // Check if user is a member
    const membership = await prisma.teamMember.findFirst({
      where: {
        teamId,
        userId: createdById
      }
    });

    if (!membership) {
      throw new Error('You are not a member of this team');
    }

    const event = await prisma.teamEvent.create({
      data: {
        teamId,
        title,
        description,
        startTime,
        endTime,
        createdById
      }
    });

    return event;
  } catch (error: any) {
    console.error('Error creating team event:', error);
    throw error;
  }
};

/**
 * Get team events
 */
export const getTeamEvents = async (teamId: string, userId: string) => {
  try {
    // Check if user is a member
    const membership = await prisma.teamMember.findFirst({
      where: {
        teamId,
        userId
      }
    });

    if (!membership) {
      throw new Error('You are not a member of this team');
    }

    const events = await prisma.teamEvent.findMany({
      where: { teamId },
      orderBy: {
        startTime: 'asc'
      }
    });

    return events;
  } catch (error: any) {
    console.error('Error getting team events:', error);
    throw error;
  }
};

/**
 * Delete team event
 */
export const deleteTeamEvent = async (eventId: string, userId: string) => {
  try {
    const event = await prisma.teamEvent.findUnique({
      where: { id: eventId },
      include: {
        team: {
          include: {
            members: true
          }
        }
      }
    });

    if (!event) {
      throw new Error('Event not found');
    }

    // Check if user is admin/owner or event creator
    const userMembership = event.team.members.find(m => m.userId === userId);
    
    if (!userMembership) {
      throw new Error('You are not a member of this team');
    }

    const canDelete = 
      userMembership.role === TeamRole.OWNER ||
      userMembership.role === TeamRole.ADMIN ||
      event.createdById === userId;

    if (!canDelete) {
      throw new Error('You do not have permission to delete this event');
    }

    await prisma.teamEvent.delete({
      where: { id: eventId }
    });

    return { message: 'Event deleted successfully' };
  } catch (error: any) {
    console.error('Error deleting team event:', error);
    throw error;
  }
};

/**
 * Delete team (owner only)
 */
export const deleteTeam = async (teamId: string, userId: string) => {
  try {
    const membership = await prisma.teamMember.findFirst({
      where: {
        teamId,
        userId,
        role: TeamRole.OWNER
      }
    });

    if (!membership) {
      throw new Error('Only team owner can delete the team');
    }

    await prisma.team.delete({
      where: { id: teamId }
    });

    return { message: 'Team deleted successfully' };
  } catch (error: any) {
    console.error('Error deleting team:', error);
    throw error;
  }
};

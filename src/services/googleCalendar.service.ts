import { google } from 'googleapis';
import prisma from '../lib/prisma';

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI || 'http://localhost:5000/api/google/callback'
);

/**
 * Generate Google OAuth authorization URL
 */
export function getAuthUrl(): string {
  const scopes = [
    'https://www.googleapis.com/auth/calendar.readonly',
    'https://www.googleapis.com/auth/calendar.events',
  ];

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: scopes,
    prompt: 'consent', // Force to get refresh token
  });
}

/**
 * Exchange authorization code for tokens
 */
export async function getTokensFromCode(code: string) {
  const { tokens } = await oauth2Client.getToken(code);
  return tokens;
}

/**
 * Save Google Calendar tokens to user
 */
export async function saveUserTokens(
  userId: string,
  accessToken: string,
  refreshToken: string | null | undefined,
  expiryDate: number | null | undefined
) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      googleCalendarEnabled: true,
      googleAccessToken: accessToken,
      googleRefreshToken: refreshToken || undefined,
      googleTokenExpiry: expiryDate ? new Date(expiryDate) : null,
    },
  });
}

/**
 * Get authenticated calendar client for a user
 */
async function getCalendarClient(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      googleAccessToken: true,
      googleRefreshToken: true,
      googleTokenExpiry: true,
      googleCalendarEnabled: true,
    },
  });

  if (!user || !user.googleCalendarEnabled || !user.googleAccessToken) {
    throw new Error('Google Calendar not connected');
  }

  oauth2Client.setCredentials({
    access_token: user.googleAccessToken,
    refresh_token: user.googleRefreshToken || undefined,
    expiry_date: user.googleTokenExpiry ? user.googleTokenExpiry.getTime() : undefined,
  });

  // Refresh token if expired
  if (user.googleTokenExpiry && user.googleTokenExpiry < new Date()) {
    const { credentials } = await oauth2Client.refreshAccessToken();
    await saveUserTokens(
      userId,
      credentials.access_token!,
      credentials.refresh_token,
      credentials.expiry_date
    );
    oauth2Client.setCredentials(credentials);
  }

  return google.calendar({ version: 'v3', auth: oauth2Client });
}

/**
 * Import events from Google Calendar
 */
export async function importGoogleCalendarEvents(userId: string, calendarId: string = 'primary') {
  try {
    const calendar = await getCalendarClient(userId);

    // Get events from the last month to next 6 months
    const timeMin = new Date();
    timeMin.setMonth(timeMin.getMonth() - 1);
    const timeMax = new Date();
    timeMax.setMonth(timeMax.getMonth() + 6);

    const response = await calendar.events.list({
      calendarId,
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 100,
    });

    const googleEvents = response.data.items || [];
    const importedEvents = [];

    for (const gEvent of googleEvents) {
      // Skip all-day events
      if (!gEvent.start?.dateTime || !gEvent.end?.dateTime) {
        continue;
      }

      // Check if event already exists
      const existing = await prisma.event.findFirst({
        where: {
          userId,
          googleEventId: gEvent.id,
        },
      });

      if (existing) {
        continue; // Skip if already imported
      }

      // Create event in our database
      const newEvent = await prisma.event.create({
        data: {
          title: gEvent.summary || 'Untitled Event',
          startTime: new Date(gEvent.start.dateTime),
          endTime: new Date(gEvent.end.dateTime),
          status: 'BUSY',
          userId,
          googleCalendarId: calendarId,
          googleEventId: gEvent.id || undefined,
        },
      });

      importedEvents.push(newEvent);
    }

    return {
      imported: importedEvents.length,
      total: googleEvents.length,
      events: importedEvents,
    };
  } catch (error) {
    console.error('Import Google Calendar events error:', error);
    throw error;
  }
}

/**
 * Export event to Google Calendar
 */
export async function exportEventToGoogleCalendar(userId: string, eventId: string) {
  try {
    const calendar = await getCalendarClient(userId);

    const event = await prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!event || event.userId !== userId) {
      throw new Error('Event not found or unauthorized');
    }

    // Skip if already exported
    if (event.googleEventId) {
      return { message: 'Event already exported', eventId: event.googleEventId };
    }

    // Create event in Google Calendar
    const googleEvent = await calendar.events.insert({
      calendarId: 'primary',
      requestBody: {
        summary: event.title,
        start: {
          dateTime: event.startTime.toISOString(),
          timeZone: 'UTC',
        },
        end: {
          dateTime: event.endTime.toISOString(),
          timeZone: 'UTC',
        },
        description: `Created via SlotSwapper (Status: ${event.status})`,
      },
    });

    // Update our database with Google event ID
    await prisma.event.update({
      where: { id: eventId },
      data: {
        googleCalendarId: 'primary',
        googleEventId: googleEvent.data.id || undefined,
      },
    });

    return {
      message: 'Event exported successfully',
      eventId: googleEvent.data.id,
      link: googleEvent.data.htmlLink,
    };
  } catch (error) {
    console.error('Export event to Google Calendar error:', error);
    throw error;
  }
}

/**
 * Sync event changes to Google Calendar
 */
export async function syncEventToGoogleCalendar(userId: string, eventId: string) {
  try {
    const calendar = await getCalendarClient(userId);

    const event = await prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!event || event.userId !== userId) {
      throw new Error('Event not found or unauthorized');
    }

    if (!event.googleEventId) {
      // Export if not yet in Google Calendar
      return await exportEventToGoogleCalendar(userId, eventId);
    }

    // Update existing event in Google Calendar
    await calendar.events.update({
      calendarId: event.googleCalendarId || 'primary',
      eventId: event.googleEventId,
      requestBody: {
        summary: event.title,
        start: {
          dateTime: event.startTime.toISOString(),
          timeZone: 'UTC',
        },
        end: {
          dateTime: event.endTime.toISOString(),
          timeZone: 'UTC',
        },
        description: `Created via SlotSwapper (Status: ${event.status})`,
      },
    });

    return { message: 'Event synced successfully' };
  } catch (error) {
    console.error('Sync event to Google Calendar error:', error);
    throw error;
  }
}

/**
 * Delete event from Google Calendar
 */
export async function deleteEventFromGoogleCalendar(userId: string, eventId: string) {
  try {
    const calendar = await getCalendarClient(userId);

    const event = await prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!event || event.userId !== userId) {
      throw new Error('Event not found or unauthorized');
    }

    if (!event.googleEventId) {
      return { message: 'Event not in Google Calendar' };
    }

    // Delete from Google Calendar
    await calendar.events.delete({
      calendarId: event.googleCalendarId || 'primary',
      eventId: event.googleEventId,
    });

    return { message: 'Event deleted from Google Calendar' };
  } catch (error) {
    console.error('Delete event from Google Calendar error:', error);
    throw error;
  }
}

/**
 * Disconnect Google Calendar
 */
export async function disconnectGoogleCalendar(userId: string) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      googleCalendarEnabled: false,
      googleAccessToken: null,
      googleRefreshToken: null,
      googleTokenExpiry: null,
    },
  });

  return { message: 'Google Calendar disconnected successfully' };
}

/**
 * Get user's Google Calendar connection status
 */
export async function getGoogleCalendarStatus(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      googleCalendarEnabled: true,
      googleTokenExpiry: true,
    },
  });

  return {
    connected: user?.googleCalendarEnabled || false,
    tokenExpiry: user?.googleTokenExpiry,
  };
}

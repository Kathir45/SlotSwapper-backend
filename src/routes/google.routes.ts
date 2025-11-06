import { Router } from 'express';
import { AuthRequest, authenticateToken } from '../middleware/auth.middleware';
import { Response } from 'express';
import {
  getAuthUrl,
  getTokensFromCode,
  saveUserTokens,
  importGoogleCalendarEvents,
  exportEventToGoogleCalendar,
  syncEventToGoogleCalendar,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
} from '../services/googleCalendar.service';

const router = Router();

/**
 * GET /api/google/auth-url
 * Get Google OAuth authorization URL
 */
router.get('/auth-url', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const authUrl = getAuthUrl();
    res.json({ authUrl });
  } catch (error: any) {
    console.error('Get auth URL error:', error);
    res.status(500).json({ error: error.message || 'Failed to generate auth URL' });
  }
});

/**
 * GET /api/google/callback
 * Handle OAuth callback from Google
 */
router.get('/callback', async (req, res) => {
  try {
    const { code, state } = req.query;

    if (!code) {
      return res.status(400).json({ error: 'Authorization code missing' });
    }

    const tokens = await getTokensFromCode(code as string);

    // In production, you'd decode the state parameter to get userId
    // For now, return tokens to frontend to complete the flow
    res.send(`
      <html>
        <body>
          <h2>Authorization Successful!</h2>
          <p>You can close this window and return to SlotSwapper.</p>
          <script>
            window.opener.postMessage({ 
              type: 'GOOGLE_AUTH_SUCCESS',
              tokens: ${JSON.stringify(tokens)}
            }, '*');
            setTimeout(() => window.close(), 2000);
          </script>
        </body>
      </html>
    `);
  } catch (error: any) {
    console.error('OAuth callback error:', error);
    res.status(500).send(`
      <html>
        <body>
          <h2>Authorization Failed</h2>
          <p>Error: ${error.message}</p>
          <p>Please try again.</p>
        </body>
      </html>
    `);
  }
});

/**
 * POST /api/google/connect
 * Save Google Calendar tokens after OAuth
 */
router.post('/connect', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { accessToken, refreshToken, expiryDate } = req.body;

    if (!accessToken) {
      return res.status(400).json({ error: 'Access token required' });
    }

    await saveUserTokens(userId, accessToken, refreshToken, expiryDate);

    res.json({ message: 'Google Calendar connected successfully' });
  } catch (error: any) {
    console.error('Connect Google Calendar error:', error);
    res.status(500).json({ error: error.message || 'Failed to connect Google Calendar' });
  }
});

/**
 * GET /api/google/status
 * Get Google Calendar connection status
 */
router.get('/status', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const status = await getGoogleCalendarStatus(userId);
    res.json(status);
  } catch (error: any) {
    console.error('Get Google Calendar status error:', error);
    res.status(500).json({ error: error.message || 'Failed to get status' });
  }
});

/**
 * POST /api/google/import
 * Import events from Google Calendar
 */
router.post('/import', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { calendarId } = req.body;

    const result = await importGoogleCalendarEvents(userId, calendarId);

    res.json({
      message: `Imported ${result.imported} events out of ${result.total}`,
      ...result,
    });
  } catch (error: any) {
    console.error('Import events error:', error);
    res.status(500).json({ error: error.message || 'Failed to import events' });
  }
});

/**
 * POST /api/google/export/:eventId
 * Export specific event to Google Calendar
 */
router.post('/export/:eventId', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { eventId } = req.params;

    const result = await exportEventToGoogleCalendar(userId, eventId);

    res.json(result);
  } catch (error: any) {
    console.error('Export event error:', error);
    res.status(500).json({ error: error.message || 'Failed to export event' });
  }
});

/**
 * POST /api/google/sync/:eventId
 * Sync event changes to Google Calendar
 */
router.post('/sync/:eventId', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { eventId } = req.params;

    const result = await syncEventToGoogleCalendar(userId, eventId);

    res.json(result);
  } catch (error: any) {
    console.error('Sync event error:', error);
    res.status(500).json({ error: error.message || 'Failed to sync event' });
  }
});

/**
 * POST /api/google/disconnect
 * Disconnect Google Calendar
 */
router.post('/disconnect', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const result = await disconnectGoogleCalendar(userId);
    res.json(result);
  } catch (error: any) {
    console.error('Disconnect Google Calendar error:', error);
    res.status(500).json({ error: error.message || 'Failed to disconnect' });
  }
});

export default router;

import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { sendSwapRequestEmail } from '../services/email.service';

const router = Router();

// Test email endpoint - only for development
if (process.env.NODE_ENV === 'development') {
  router.post('/test-email', authenticateToken, async (req, res) => {
    try {
      const { email } = req.body;
      
      if (!email) {
        return res.status(400).json({ error: 'Email address is required' });
      }

      console.log('🧪 Testing email service...');
      console.log('   Sending test email to:', email);
      console.log('   FROM_EMAIL:', process.env.FROM_EMAIL);
      console.log('   API Key configured:', !!process.env.RESEND_API_KEY);

      const result = await sendSwapRequestEmail({
        recipientEmail: email,
        recipientName: 'Test User',
        requesterName: 'System Test',
        mySlot: {
          title: 'Test Slot A',
          startTime: new Date(),
          endTime: new Date(Date.now() + 3600000),
        },
        theirSlot: {
          title: 'Test Slot B',
          startTime: new Date(Date.now() + 7200000),
          endTime: new Date(Date.now() + 10800000),
        },
      });

      if (result.success) {
        res.json({
          success: true,
          message: 'Test email sent successfully!',
          emailId: result.emailId || 'N/A',
          note: 'Check your inbox (and spam folder)',
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to send test email',
          details: result.error,
        });
      }
    } catch (error: any) {
      console.error('Test email error:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Unknown error',
      });
    }
  });
}

export default router;

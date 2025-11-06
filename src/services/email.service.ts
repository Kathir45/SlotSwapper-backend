import { Resend } from 'resend';

// Initialize Resend client only if API key is available
const resend = process.env.RESEND_API_KEY && process.env.RESEND_API_KEY !== 're_123456789' 
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

const FROM_EMAIL = process.env.FROM_EMAIL || 'onboarding@resend.dev';

// Check if email service is configured
const isEmailEnabled = () => {
  if (!resend) {
    console.warn('⚠️  Email service not configured. Set RESEND_API_KEY in .env to enable emails.');
    return false;
  }
  return true;
};

export interface SwapRequestEmailData {
  recipientEmail: string;
  recipientName: string;
  requesterName: string;
  mySlot: {
    title: string;
    startTime: Date;
    endTime: Date;
  };
  theirSlot: {
    title: string;
    startTime: Date;
    endTime: Date;
  };
}

export interface SwapResponseEmailData {
  recipientEmail: string;
  recipientName: string;
  responderName: string;
  accepted: boolean;
  mySlot: {
    title: string;
    startTime: Date;
    endTime: Date;
  };
  theirSlot: {
    title: string;
    startTime: Date;
    endTime: Date;
  };
}

// Send email when someone requests a swap
export const sendSwapRequestEmail = async (data: SwapRequestEmailData) => {
  if (!isEmailEnabled()) {
    console.log('📧 [DISABLED] Would send swap request email to:', data.recipientEmail);
    return { success: true, disabled: true };
  }

  try {
    console.log(`📧 Attempting to send swap request email to: ${data.recipientEmail}`);
    
    const formattedMySlot = `${data.mySlot.title} (${new Date(data.mySlot.startTime).toLocaleString()} - ${new Date(data.mySlot.endTime).toLocaleString()})`;
    const formattedTheirSlot = `${data.theirSlot.title} (${new Date(data.theirSlot.startTime).toLocaleString()} - ${new Date(data.theirSlot.endTime).toLocaleString()})`;

    const result = await resend!.emails.send({
      from: FROM_EMAIL,
      to: data.recipientEmail,
      subject: '🔄 New Swap Request - SlotSwapper',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #3498db;">🔄 New Swap Request!</h2>
          
          <p>Hi <strong>${data.recipientName}</strong>,</p>
          
          <p><strong>${data.requesterName}</strong> wants to swap time slots with you!</p>
          
          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0;">Swap Details:</h3>
            
            <p><strong>They offer:</strong><br/>
            ${formattedMySlot}</p>
            
            <p style="text-align: center; font-size: 24px; margin: 10px 0;">⇄</p>
            
            <p><strong>For your slot:</strong><br/>
            ${formattedTheirSlot}</p>
          </div>
          
          <p>Log in to SlotSwapper to accept or reject this request.</p>
          
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd;">
            <p style="color: #7f8c8d; font-size: 12px;">
              This email was sent from SlotSwapper. If you didn't expect this, please ignore it.
            </p>
          </div>
        </div>
      `,
    });

    console.log(`✅ Swap request email sent successfully to ${data.recipientEmail}`);
    console.log(`   Email ID:`, result.data?.id);
    return { success: true, emailId: result.data?.id };
  } catch (error: any) {
    console.error('❌ Failed to send swap request email:');
    console.error('   To:', data.recipientEmail);
    console.error('   Error:', error.message || error);
    console.error('   Full error:', JSON.stringify(error, null, 2));
    return { success: false, error };
  }
};

// Send email when someone accepts/rejects a swap
export const sendSwapResponseEmail = async (data: SwapResponseEmailData) => {
  if (!isEmailEnabled()) {
    console.log(`📧 [DISABLED] Would send swap ${data.accepted ? 'accepted' : 'rejected'} email to:`, data.recipientEmail);
    return { success: true, disabled: true };
  }

  try {
    console.log(`📧 Attempting to send swap ${data.accepted ? 'acceptance' : 'rejection'} email to: ${data.recipientEmail}`);
    
    const formattedMySlot = `${data.mySlot.title} (${new Date(data.mySlot.startTime).toLocaleString()} - ${new Date(data.mySlot.endTime).toLocaleString()})`;
    const formattedTheirSlot = `${data.theirSlot.title} (${new Date(data.theirSlot.startTime).toLocaleString()} - ${new Date(data.theirSlot.endTime).toLocaleString()})`;

    const subject = data.accepted
      ? '✅ Swap Request Accepted!'
      : '❌ Swap Request Rejected';

    const statusColor = data.accepted ? '#2ecc71' : '#e74c3c';
    const statusIcon = data.accepted ? '✅' : '❌';
    const statusText = data.accepted ? 'accepted' : 'rejected';

    const result = await resend!.emails.send({
      from: FROM_EMAIL,
      to: data.recipientEmail,
      subject: `${statusIcon} Swap Request ${data.accepted ? 'Accepted' : 'Rejected'} - SlotSwapper`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: ${statusColor};">${statusIcon} Swap Request ${statusText.charAt(0).toUpperCase() + statusText.slice(1)}!</h2>
          
          <p>Hi <strong>${data.recipientName}</strong>,</p>
          
          <p><strong>${data.responderName}</strong> has <strong>${statusText}</strong> your swap request.</p>
          
          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0;">Swap Details:</h3>
            
            <p><strong>Your slot:</strong><br/>
            ${formattedMySlot}</p>
            
            <p style="text-align: center; font-size: 24px; margin: 10px 0;">⇄</p>
            
            <p><strong>Their slot:</strong><br/>
            ${formattedTheirSlot}</p>
          </div>
          
          ${data.accepted
            ? '<p style="color: #2ecc71; font-weight: bold;">🎉 The slots have been swapped! Check your calendar to see the changes.</p>'
            : '<p style="color: #7f8c8d;">You can find other swappable slots in the marketplace.</p>'
          }
          
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd;">
            <p style="color: #7f8c8d; font-size: 12px;">
              This email was sent from SlotSwapper. If you didn't expect this, please ignore it.
            </p>
          </div>
        </div>
      `,
    });

    console.log(`✅ Swap ${data.accepted ? 'acceptance' : 'rejection'} email sent successfully to ${data.recipientEmail}`);
    console.log(`   Email ID:`, result.data?.id);
    return { success: true, emailId: result.data?.id };
  } catch (error: any) {
    console.error(`❌ Failed to send swap ${data.accepted ? 'acceptance' : 'rejection'} email:`);
    console.error('   To:', data.recipientEmail);
    console.error('   Error:', error.message || error);
    console.error('   Full error:', JSON.stringify(error, null, 2));
    return { success: false, error };
  }
};

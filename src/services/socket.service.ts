import { Server as HTTPServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';

interface AuthenticatedSocket extends Socket {
  userId?: string;
}

class SocketService {
  private io: Server | null = null;
  private userSockets: Map<string, string> = new Map(); // userId -> socketId

  initialize(httpServer: HTTPServer) {
    this.io = new Server(httpServer, {
      cors: {
        origin: process.env.FRONTEND_URL || 'http://localhost:3000',
        methods: ['GET', 'POST'],
        credentials: true,
      },
    });

    this.io.use(this.authenticate);
    this.io.on('connection', this.handleConnection);

    console.log('✅ Socket.io initialized');
  }

  private authenticate = async (socket: AuthenticatedSocket, next: (err?: Error) => void) => {
    try {
      const token = socket.handshake.auth.token;
      
      if (!token) {
        return next(new Error('Authentication error: No token provided'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key') as { userId: string };
      socket.userId = decoded.userId;
      
      next();
    } catch (error) {
      next(new Error('Authentication error: Invalid token'));
    }
  };

  private handleConnection = (socket: AuthenticatedSocket) => {
    const userId = socket.userId;
    
    if (!userId) {
      socket.disconnect();
      return;
    }

    // Store the socket connection
    this.userSockets.set(userId, socket.id);
    console.log(`🔌 User ${userId} connected (socket: ${socket.id})`);

    // Join user's personal room
    socket.join(`user:${userId}`);

    // Handle disconnection
    socket.on('disconnect', () => {
      this.userSockets.delete(userId);
      console.log(`🔌 User ${userId} disconnected`);
    });

    // Send connection confirmation
    socket.emit('connected', { message: 'Connected to real-time notifications' });
  };

  /**
   * Emit a swap request notification to a specific user
   */
  emitSwapRequest(userId: string, data: any) {
    if (!this.io) return;
    
    this.io.to(`user:${userId}`).emit('swap:new-request', data);
    console.log(`📨 Sent swap request notification to user ${userId}`);
  }

  /**
   * Emit a swap response notification (accepted/rejected)
   */
  emitSwapResponse(userId: string, data: any) {
    if (!this.io) return;
    
    this.io.to(`user:${userId}`).emit('swap:response', data);
    console.log(`📨 Sent swap response notification to user ${userId}`);
  }

  /**
   * Emit trust score update notification
   */
  emitTrustScoreUpdate(userId: string, data: any) {
    if (!this.io) return;
    
    this.io.to(`user:${userId}`).emit('trust-score:updated', data);
    console.log(`📊 Sent trust score update to user ${userId}`);
  }

  /**
   * Emit event update notification
   */
  emitEventUpdate(userId: string, data: any) {
    if (!this.io) return;
    
    this.io.to(`user:${userId}`).emit('event:updated', data);
    console.log(`📅 Sent event update to user ${userId}`);
  }

  /**
   * Check if a user is currently online
   */
  isUserOnline(userId: string): boolean {
    return this.userSockets.has(userId);
  }

  /**
   * Get all online users count
   */
  getOnlineUsersCount(): number {
    return this.userSockets.size;
  }
}

// Export singleton instance
export const socketService = new SocketService();

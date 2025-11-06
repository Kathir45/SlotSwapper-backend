import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.routes';
import eventRoutes from './routes/event.routes';
import swapRoutes from './routes/swap.routes';
import profileRoutes from './routes/profile.routes';
import testRoutes from './routes/test.routes';
import leaderboardRoutes from './routes/leaderboard.routes';
import matchingRoutes from './routes/matching.routes';
import googleRoutes from './routes/google.routes';
import swapChainRoutes from './routes/swapChain.routes';
import teamRoutes from './routes/team.routes';
import { errorHandler } from './middleware/error.middleware';
import { socketService } from './services/socket.service';

dotenv.config();

const app = express();
const httpServer = http.createServer(app);
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api', swapRoutes);
app.use('/api', profileRoutes);
app.use('/api', testRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/matches', matchingRoutes);
app.use('/api/google', googleRoutes);
app.use('/api/chains', swapChainRoutes);
app.use('/api/teams', teamRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'SlotSwapper API is running' });
});

// Error handling middleware (must be last)
app.use(errorHandler);

// Initialize Socket.io
socketService.initialize(httpServer);

httpServer.listen(PORT, () => {
  console.log(`🚀 Server is running on port ${PORT}`);
});

export default app;

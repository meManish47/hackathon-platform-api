import 'module-alias/register';
import http from 'http';
import app from '@/app';
import { env } from '@/config/env';
import { prisma } from '@/config/db';
import { connectRedis } from '@/config/redis';
import { initWebSocket } from '@/config/websocket';

const startServer = async () => {
  try {
    // Connect to Database
    await prisma.$connect();
    console.log('✅ Connected to PostgreSQL via Prisma');

    // Connect to Redis (primary + publisher clients)
    await connectRedis();

    // Create HTTP server so WebSocket can share the same port
    const server = http.createServer(app);

    // Initialize WebSocket server on ws://host/ws
    initWebSocket(server);
    console.log('✅ WebSocket server initialized on /ws');

    server.listen(env.PORT, () => {
      console.log(`🚀 Server running in ${env.NODE_ENV} mode on port ${env.PORT}`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

import 'dotenv/config';
import http from 'http';
import app from './app.js';
import { connectDB } from './config/db.js';
import { initSocket } from './socket.js';

const PORT = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 5000;

async function startServer() {
  try {
    await connectDB();
    const httpServer = http.createServer(app);
    initSocket(httpServer, process.env.CLIENT_URL);
    httpServer.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();

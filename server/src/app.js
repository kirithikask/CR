import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import healthRouter from './routes/health.js';
import workspacesRouter from './routes/workspaces.js';
import aiRouter from './routes/ai.js';
import authRouter from './routes/auth.js';
import sessionsRouter from './routes/sessions.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(morgan('dev'));
app.use(express.json());

app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api', sessionsRouter);
app.use('/api/workspaces', workspacesRouter);
app.use('/api', aiRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
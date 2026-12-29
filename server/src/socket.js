import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from './models/User.js';
import ReviewSession from './models/ReviewSession.js';
import Workspace from './models/Workspace.js';
import { resolveRole } from './utils/roles.js';
import { setIo } from './realtime.js';

export function initSocket(httpServer, clientUrl) {
  const io = new Server(httpServer, {
    cors: {
      origin: clientUrl || 'http://localhost:5173',
      credentials: true,
    },
  });

  // sessionId -> Map<socketId, { id, name, email, role }>
  const presence = new Map();

  function usersInSession(sessionId) {
    const room = presence.get(String(sessionId));
    if (!room) return [];
    const byUser = new Map();
    for (const user of room.values()) {
      byUser.set(user.id, user);
    }
    return [...byUser.values()];
  }

  function broadcastPresence(sessionId) {
    io.to(`session:${String(sessionId)}`).emit('presence:update', {
      sessionId: String(sessionId),
      users: usersInSession(sessionId),
    });
  }

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Not authorized'));
      const payload = jwt.verify(token, process.env.JWT_SECRET || 'devsecret');
      if (!mongoose.isValidObjectId(payload.id)) return next(new Error('Not authorized'));
      const user = await User.findById(payload.id).select('name email');
      if (!user) return next(new Error('Not authorized'));
      socket.user = { id: String(user._id), name: user.name, email: user.email };
      next();
    } catch {
      next(new Error('Not authorized'));
    }
  });

  io.on('connection', (socket) => {
    const joined = new Set();

    socket.on('session:join', async (payload = {}, ack) => {
      const send = typeof ack === 'function' ? ack : () => {};
      try {
        const { sessionId } = payload;
        if (!sessionId || !mongoose.isValidObjectId(sessionId)) {
          socket.emit('session:error', { message: 'Session not found' });
          return send({ ok: false, error: 'Session not found' });
        }
        const sid = String(sessionId);
        if (joined.has(sid)) {
          return send({ ok: true, users: usersInSession(sid) });
        }
        const session = await ReviewSession.findById(sid).select('workspaceId');
        if (!session) {
          socket.emit('session:error', { message: 'Session not found' });
          return send({ ok: false, error: 'Session not found' });
        }
        const workspace = await Workspace.findById(session.workspaceId);
        const role = resolveRole(workspace, socket.user.id);
        if (!role) {
          socket.emit('session:error', { message: 'You do not have access to this session' });
          return send({ ok: false, error: 'Forbidden' });
        }
        await socket.join(`session:${sid}`);
        joined.add(sid);
        if (!presence.has(sid)) presence.set(sid, new Map());
        presence.get(sid).set(socket.id, { ...socket.user, role });
        broadcastPresence(sid);
        send({ ok: true, users: usersInSession(sid) });
      } catch {
        socket.emit('session:error', { message: 'Unable to join session' });
        send({ ok: false, error: 'Unable to join session' });
      }
    });

    socket.on('thread:typing', (payload = {}) => {
      const sid = String(payload.sessionId || '');
      if (!joined.has(sid)) return;
      socket.to(`session:${sid}`).emit('thread:typing', {
        sessionId: sid,
        threadId: payload.threadId ? String(payload.threadId) : null,
        user: { id: socket.user.id, name: socket.user.name },
      });
    });

    socket.on('disconnect', () => {
      for (const sid of joined) {
        const room = presence.get(sid);
        if (room) {
          room.delete(socket.id);
          if (room.size === 0) presence.delete(sid);
        }
        broadcastPresence(sid);
      }
      joined.clear();
    });
  });

  setIo(io);
  return io;
}

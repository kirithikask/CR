let io = null;

export function setIo(instance) {
  io = instance;
}

export function emitToSession(sessionId, event, payload) {
  if (!io || !sessionId) return;
  io.to(`session:${String(sessionId)}`).emit(event, payload);
}

export function refreshTokenBudget(workspace) {
  const now = new Date();
  const last = workspace.tokensResetAt ? new Date(workspace.tokensResetAt) : null;
  const sameUtcDay =
    last &&
    last.getUTCFullYear() === now.getUTCFullYear() &&
    last.getUTCMonth() === now.getUTCMonth() &&
    last.getUTCDate() === now.getUTCDate();
  if (!sameUtcDay) {
    workspace.tokensUsedToday = 0;
    workspace.tokensResetAt = now;
    return true;
  }
  return false;
}

export function serializeWorkspace(workspace, userId) {
  const obj = workspace.toObject ? workspace.toObject() : workspace;
  const role =
    String(obj.owner?._id || obj.owner) === String(userId)
      ? 'OWNER'
      : (obj.members || []).find((m) => String(m.user?._id || m.user) === String(userId))?.role ||
        null;
  const members = (obj.members || []).map((m) => {
    const user = m.user && m.user._id ? m.user : null;
    return {
      user: user
        ? { id: String(user._id), name: user.name, email: user.email }
        : { id: String(m.user), name: 'Unknown user', email: '' },
      role: m.role,
    };
  });
  return {
    id: String(obj._id),
    name: obj.name,
    owner: String(obj.owner?._id || obj.owner),
    members,
    myRole: role,
    tokensUsedToday: obj.tokensUsedToday,
    dailyTokenLimit: obj.dailyTokenLimit,
    tokensResetAt: obj.tokensResetAt,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

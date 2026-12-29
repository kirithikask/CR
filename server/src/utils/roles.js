export const ROLES = ['OWNER', 'REVIEWER', 'VIEWER'];

export function resolveRole(workspace, userId) {
  if (!workspace || !userId) return null;
  if (String(workspace.owner?._id || workspace.owner) === String(userId)) return 'OWNER';
  const member = (workspace.members || []).find(
    (m) => String(m.user?._id || m.user) === String(userId)
  );
  return member?.role || null;
}

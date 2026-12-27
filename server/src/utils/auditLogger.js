import { ActivityLog } from '../models/index.js';

/**
 * Best-effort audit logger — never blocks or crashes the main request if logging fails.
 */
export const logActivity = async ({
  actor,
  action,
  targetType,
  targetId = '',
  summary,
}) => {
  try {
    if (!actor?._id) return;
    await ActivityLog.create({
      actorId: actor._id,
      actorName: actor.name || 'Unknown',
      actorRole: actor.role || 'unknown',
      action,
      targetType,
      targetId: String(targetId || ''),
      summary,
    });
  } catch (err) {
    console.error('[AuditLog Error]', err.message);
  }
};

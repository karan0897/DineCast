import type { DbClient } from '../db/pool.js';

export interface AuditLogInput {
  actorUserId: number | null;
  messId?: number | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(db: DbClient, input: AuditLogInput): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (actor_user_id, mess_id, action, entity_type, entity_id, metadata_json)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      input.actorUserId,
      input.messId ?? null,
      input.action,
      input.entityType,
      input.entityId ?? null,
      JSON.stringify(input.metadata ?? {}),
    ]
  );
}

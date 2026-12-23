import { q } from './db';

/**
 * Every change to master data lands here. The forecourt and the accounting
 * team both answer "who changed this vehicle's tag, and when" from this table.
 */
export async function audit(opts: {
  actor?: string;
  action: string;
  entity: string;
  entityId?: string | number | null;
  before?: unknown;
  after?: unknown;
}) {
  await q(
    `insert into audit_log (actor, action, entity, entity_id, before, after)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      opts.actor ?? 'admin',
      opts.action,
      opts.entity,
      opts.entityId != null ? String(opts.entityId) : null,
      opts.before ? JSON.stringify(opts.before) : null,
      opts.after ? JSON.stringify(opts.after) : null,
    ]
  );
}

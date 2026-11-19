import type { Transaction } from './database';
import { outbox } from './schema';

export function enqueue(
  tx: Transaction,
  change: { entity: string; entityId: string; op: string; data: object },
) {
  tx.insert(outbox)
    .values({
      entity: change.entity,
      entityId: change.entityId,
      op: change.op,
      payload: change.data,
      createdAt: Date.now(),
    })
    .run();
}

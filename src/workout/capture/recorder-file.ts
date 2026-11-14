import { writeGzip } from 'reprepgo-gzip-file';

import { inAccountFolder } from '@/storage/account';
import { answerNow, coversTraces } from '@/storage/consent';
import { settleUnasked, sweepTraceTemps, traceFolder, traceTemp } from '@/storage/set-files';
import type { TraceBuilder, TraceInfo } from '@/storage/trace-file';

const jobs = new Map<string, { discarded: boolean }>();

export const sweepTraceWrites = () => sweepTraceTemps(jobs);

/** Discard also cancels a finished set's write if it has not landed yet. */
export function discardTraceWrites(setIds: readonly string[]) {
  for (const setId of setIds) {
    const job = jobs.get(setId);
    if (job) job.discarded = true;
  }
}

/**
 * Lets the between-sets view paint, finishes the packed trace, then gzips and writes it natively off the
 * JS thread. A kept set's job outlives its session.
 */
export async function writeTrace(info: TraceInfo, trace: TraceBuilder) {
  const job = { discarded: false };
  jobs.set(info.setId, job);
  try {
    // Queued now, not after paint: a delete, sign-out or no asked for meanwhile waits for this trace.
    await inAccountFolder(() => write(info, trace, job));
  } catch (error) {
    console.warn('[recorder] could not write', error);
  } finally {
    jobs.delete(info.setId);
  }
}

/**
 * The write itself, in the account's folder as the jobs before it left it. It holds the folder through
 * paint, so a backgrounded app (no frames) holds up Share or sign-in moving the folder until it returns.
 */
async function write(info: TraceInfo, trace: TraceBuilder, job: { discarded: boolean }) {
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  if (job.discarded) return;
  // shortcut: one quantizing pass over the set still runs on Hermes after paint, and backgrounding
  // delays it until return; persist earlier if killed background jobs matter.
  const bytes = trace.bytes(info);
  const folder = traceFolder(
    !info.asked ? 'unasked' : coversTraces(info.consent) ? 'pending' : 'private',
  );
  folder.create({ intermediates: true, idempotent: true });
  const temp = traceTemp(info.setId, folder);
  await writeGzip(bytes.buffer, temp.uri);
  if (job.discarded) {
    if (temp.exists) temp.delete();
    return;
  }
  // shortcut: no fsync, a power cut right after the rename can leave an empty file; fsync if pulled traces ever show one.
  temp.rename(`${info.setId}.sht`);
  // Answered while it was being written: it goes where the answer sent the others.
  if (!info.asked) await settleUnasked(answerNow());
}

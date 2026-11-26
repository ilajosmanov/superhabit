import { writeGzip } from 'reprepgo-gzip-file';

import { inAccountFolder } from '@/storage/account';
import { answerNow, coversTraces } from '@/storage/consent';
import {
  makeFolder,
  settleUnasked,
  sweepTraceTemps,
  traceFolder,
  traceTemp,
} from '@/storage/set-files';
import type { TraceBuilder, TraceInfo } from '@/storage/trace-file';
import { warn } from '@/lib/log';

const jobs = new Map<string, { discarded: boolean }>();

export const sweepTraceWrites = () => sweepTraceTemps(jobs);

export function discardTraceWrites(setIds: readonly string[]) {
  for (const setId of setIds) {
    const job = jobs.get(setId);
    if (job) job.discarded = true;
  }
}

export async function writeTrace(info: TraceInfo, trace: TraceBuilder) {
  const job = { discarded: false };
  jobs.set(info.setId, job);
  try {
    await inAccountFolder(() => write(info, trace, job));
  } catch (error) {
    warn('recorder', 'could not write', error);
  } finally {
    jobs.delete(info.setId);
  }
}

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
  makeFolder(folder);
  const temp = traceTemp(info.setId, folder);
  await writeGzip(bytes.buffer, temp.uri);
  if (job.discarded) {
    if (temp.exists) temp.delete();
    return;
  }
  // shortcut: no fsync, a power cut right after the rename can leave an empty file; fsync if pulled traces ever show one.
  temp.rename(`${info.setId}.sht`);
  if (!info.asked) await settleUnasked(answerNow());
}

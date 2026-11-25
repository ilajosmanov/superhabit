import { z } from 'zod';

export const POLL_INTERVAL = 2_000;

export const startedSchema = z.object({ job: z.string() });

export const jobSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('running') }),
  z.object({ status: z.literal('written'), report: z.unknown() }),
  z.object({ status: z.literal('refused') }),
  z.object({ status: z.literal('failed') }),
]);
export type Job = z.infer<typeof jobSchema>;

export const latestSchema = z.object({
  report: z.unknown(),
  running: z.object({ review: z.string().nullable(), next: z.string().nullable() }),
});
export type Latest = z.infer<typeof latestSchema>;

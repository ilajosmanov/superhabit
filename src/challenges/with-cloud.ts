import type { CloudTake } from '@/account/store';
import { takeOf, type VideoType } from '@/storage/set-files';

export function withCloud(
  local: ReadonlyMap<string, readonly string[]>,
  cloud: readonly CloudTake[],
  uriOf: (setId: string, take: number, type: VideoType) => string,
): ReadonlyMap<string, readonly string[]> {
  if (cloud.length === 0) return local;
  const sets = new Map<string, Map<number, string>>();
  for (const [setId, uris] of local)
    sets.set(setId, new Map(uris.map((uri, i) => [takeOf(uri)?.take ?? i, uri])));
  for (const { setId, take, type } of cloud) {
    const takes = sets.get(setId) ?? new Map<number, string>();
    if (!takes.has(take)) takes.set(take, uriOf(setId, take, type));
    sets.set(setId, takes);
  }
  return new Map(
    [...sets].map(([setId, takes]) => [
      setId,
      [...takes].sort(([a], [b]) => a - b).map(([, uri]) => uri),
    ]),
  );
}

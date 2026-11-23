import { Redirect } from 'expo-router';
import { lazy, Suspense } from 'react';

const Preview = __DEV__ ? lazy(() => import('@/leaderboard/__fixtures__/preview')) : null;

export default function DevLeagueRoute() {
  if (!Preview) return <Redirect href="/" />;
  return (
    <Suspense>
      <Preview />
    </Suspense>
  );
}

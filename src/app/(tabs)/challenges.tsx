import { useIsFocused } from 'expo-router';
import { catalog } from '@/challenges/library-view';
import { useLibrary, useYourRuns } from '@/challenges/library-live';
import {
  Catalog,
  CatalogFilters,
  FILTERS_STYLE,
  useCatalogFilter,
} from '@/challenges/components/catalog';
import { YourChallenges } from '@/challenges/components/your-challenges';
import { CoachCard } from '@/coach/components/coach-card';
import { useCoachEntry } from '@/coach/coach-live';
import { Screen } from '@/components/screen';
import { Later } from '@/components/later';

// shortcut: a run drops off both rows once it is over (it stays in the database); list finished runs
// when there is a history screen.
function ChallengesScreen() {
  const library = useLibrary();
  const running = useYourRuns();
  const filter = useCatalogFilter(catalog(library, running));
  const coach = useCoachEntry();
  const locked = coach.kind === 'locked';
  return (
    <Screen label="REPREPGO" title="Challenges" pin={2} scroll={filter.scroll}>
      {!locked && <CoachCard entry={coach} />}
      <YourChallenges joined={running} />
      {locked && <CoachCard entry={coach} />}
      <CatalogFilters filter={filter} style={FILTERS_STYLE} />
      <Catalog filter={filter} />
    </Screen>
  );
}

export default function ChallengesRoute() {
  return (
    <Later now={useIsFocused()}>
      <ChallengesScreen />
    </Later>
  );
}

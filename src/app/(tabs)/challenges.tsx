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
import { CoachButton } from '@/coach/components/coach-button';
import { Screen } from '@/components/screen';
import { Later } from '@/components/later';

// shortcut: a run drops off both rows once it is over (it stays in the database); list finished runs
// when there is a history screen.
function ChallengesScreen() {
  const library = useLibrary();
  const running = useYourRuns().filter((entry) => entry.arenaId === null);
  const filter = useCatalogFilter(catalog(library, running));
  return (
    <Screen
      label="REPREPGO"
      title="Challenges"
      pin={1}
      scroll={filter.scroll}
      action={<CoachButton edge />}
    >
      <YourChallenges joined={running} />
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

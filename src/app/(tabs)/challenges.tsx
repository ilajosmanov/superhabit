import { useIsFocused, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { catalog } from '@/challenges/library-view';
import { useLibrary, useYourRuns } from '@/challenges/library-live';
import {
  Catalog,
  CatalogFilters,
  FILTERS_STYLE,
  useCatalogFilter,
} from '@/challenges/components/catalog';
import { ChallengesIntro } from '@/challenges/components/challenges-intro';
import { YourChallenges } from '@/challenges/components/your-challenges';
import { CoachButton } from '@/coach/components/coach-button';
import { IconButton } from '@/components/icon-button';
import { Screen } from '@/components/screen';
import { Later } from '@/components/later';
import { introSeen, keepIntroSeen } from '@/storage/intro-seen';

// shortcut: a run drops off both rows once it is over (it stays in the database); list finished runs
// when there is a history screen.
function ChallengesScreen() {
  const library = useLibrary();
  const running = useYourRuns();
  const filter = useCatalogFilter(catalog(library, running));
  const router = useRouter();
  const [intro, setIntro] = useState(() => !introSeen('challenges'));
  const close = () => {
    keepIntroSeen('challenges');
    setIntro(false);
  };
  if (intro) {
    return (
      <ChallengesIntro
        onClose={close}
        onCreate={() => {
          close();
          router.push('/create');
        }}
      />
    );
  }
  return (
    <Screen
      label="REPREPGO"
      title="Challenges"
      pin={1}
      scroll={filter.scroll}
      action={
        <View className="flex-row">
          <IconButton icon="help" label="How challenges work" onPress={() => setIntro(true)} />
          <CoachButton edge />
        </View>
      }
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

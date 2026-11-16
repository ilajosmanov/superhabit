import { usePreventRemove, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import {
  autoName,
  FREE_COMPLEX_CHALLENGES,
  isComplex,
  partPlacement,
  sameAs,
  setName,
  setRestartOnMiss,
  toChallenge,
} from '@/challenges/builder';
import { useColors } from '@/components/colors';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { saveFailed } from '@/components/save-failed';
import { Screen } from '@/components/screen';
import { SwitchRow } from '@/components/switch-row';
import { TonalButton } from '@/components/tonal-button';
import { SETUP } from '@/exercises/exercise';

import { BUILD, useBuild } from './build-flow';
import { BuilderDays } from './builder-days';
import { BuilderPart } from './builder-part';
import { BuilderRibbon } from './builder-ribbon';
import { NameField } from './name-field';

/**
 * Design 25b: the challenge page you can edit. The name, the day set by set, the parts as cards (a row
 * opens its screen, 25c; a part's rounds open 25d, where it can become a ladder; a + opens 25e), + Part,
 * the days and their calendar, the restart rule. Its draft is the builder stack's (`BuildFlow`); `from`
 * is day 1: today for a new challenge, the run's start when editing.
 */
export function ChallengeBuilder() {
  const {
    draft,
    change: setDraft,
    refuse,
    initial,
    from,
    action,
    restLocked,
    taken,
    onSave,
  } = useBuild();
  const router = useRouter();
  const colors = useColors();
  // Back with unsaved changes asks first. Leaving (saved or discarded) turns the guard off in the same
  // handler, as the hook asks.
  const [leaving, setLeaving] = useState(false);
  // Saved once: the screen still takes taps while it slides away, and a second would write again.
  const saved = useRef(false);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  // The free ones are taken: the + buttons that would make this one complex are off (`BuildFlow` checks
  // every other change). One already complex (a copy of ours) keeps them; saving it is refused instead.
  const full = taken !== null && taken >= FREE_COMPLEX_CHALLENGES;
  const locked = full && !isComplex(draft.parts);
  const allowLeave = usePreventRemove(
    !leaving && !sameAs(draft, toChallenge(initial)),
    ({ repeat }) => setAsking(() => repeat),
  );

  return (
    <Screen
      footer={
        <PrimaryButton
          label={action}
          onPress={() => {
            if (saved.current) return;
            const go = onSave(draft);
            if (go === 'limit') return refuse();
            if (!go) return saveFailed();
            saved.current = true;
            setLeaving(true);
            allowLeave();
            go();
          }}
        />
      }
    >
      <NameField
        name={draft.name}
        auto={autoName(draft)}
        onChange={(name) => setDraft((d) => setName(d, name))}
      />

      <BuilderRibbon draft={draft} onOpen={(at) => router.push(BUILD.row(at))} />

      <View className="gap-3">
        {draft.parts.map((_, p) => {
          const placement = partPlacement(draft, p);
          const before = p > 0 ? partPlacement(draft, p - 1) : null;
          const moves = before !== null && placement !== 'moves' && before !== placement;
          return (
            <View key={p} className="gap-3">
              {moves && (
                <View className="flex-row items-center gap-3 px-1 py-2">
                  <Icon name="screen_rotation" size={20} color={colors.soft} />
                  <Text className="font-sans text-sm text-soft">
                    Then {SETUP[placement].place.toLowerCase()}
                  </Text>
                </View>
              )}
              <BuilderPart
                draft={draft}
                part={p}
                onRow={(at) => router.push(BUILD.row(at))}
                onRest={(at) => router.push(BUILD.rest(at))}
                onSeam={locked ? null : (seam) => router.push(BUILD.seam(seam))}
                onRounds={(part) => router.push(BUILD.part(part))}
              />
            </View>
          );
        })}
      </View>

      <View className="gap-2">
        <TonalButton
          label="Part"
          icon="add"
          wide
          disabled={locked}
          onPress={() => router.push(BUILD.newPart)}
        />
        {taken !== null && (
          <Text className="text-center font-sans text-sm text-muted">
            Free: {FREE_COMPLEX_CHALLENGES} complex challenges at a time · {taken} used
            {locked && '. Archive one to add exercises or parts.'}
            {locked && '. Archive one to add exercises or parts.'}
          </Text>
        )}
      </View>

      <BuilderDays draft={draft} from={from} restLocked={restLocked} onChange={setDraft} />

      <SwitchRow
        label="Start over if I miss a day"
        note={
          draft.restartOnMiss
            ? 'A day below your goal sends you back to day 1.'
            : 'A missed day stays empty; the run goes on.'
        }
        value={draft.restartOnMiss}
        onChange={(on) => setDraft((d) => setRestartOnMiss(d, on))}
      />

      {asking && (
        <ConfirmDialog
          title="Discard your changes?"
          text="What you changed here isn't kept."
          action="Discard"
          cancel="Keep editing"
          onConfirm={() => {
            setLeaving(true);
            setAsking(null);
            asking();
          }}
          onCancel={() => setAsking(null)}
        />
      )}
    </Screen>
  );
}

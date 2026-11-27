import { usePreventRemove, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import {
  autoName,
  FREE_COMPLEX_CHALLENGES,
  overFreeLimit,
  sameAs,
  setName,
  setRestartOnMiss,
  toChallenge,
} from '@/challenges/builder';
import { partPlacement } from '@/challenges/builder-view';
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
import { StartSheet } from './start-sheet';

export function ChallengeBuilder() {
  const {
    draft,
    change: setDraft,
    refuse,
    initial,
    action,
    taken,
    locked,
    fixed,
    onSave,
    onStart,
  } = useBuild();
  const router = useRouter();
  const colors = useColors();
  const [leaving, setLeaving] = useState(false);
  const saved = useRef(false);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const [starting, setStarting] = useState(false);
  const allowLeave = usePreventRemove(
    !leaving && !sameAs(draft, toChallenge(initial)),
    ({ repeat }) => setAsking(() => repeat),
  );

  const finish = (go: (() => void) | null) => {
    if (!go) return saveFailed();
    saved.current = true;
    setLeaving(true);
    allowLeave();
    go();
  };

  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            label={action}
            onPress={() => {
              if (saved.current) return;
              if (overFreeLimit(taken, draft.parts)) return refuse();
              if (onStart) setStarting(true);
              else finish(onSave(draft));
            }}
          />
          {onStart && (
            <StartSheet
              open={starting}
              initial={draft}
              onDismiss={() => setStarting(false)}
              onStart={(next, start) => {
                setStarting(false);
                finish(onStart(next, start));
              }}
            />
          )}
        </>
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
        {fixed ? (
          <Text className="text-center font-sans text-sm text-muted">
            One of ours: its exercises stay as they are. Change the numbers to make it harder or
            easier.
          </Text>
        ) : (
          taken !== null && (
            <Text className="text-center font-sans text-sm text-muted">
              Free: {FREE_COMPLEX_CHALLENGES} complex challenges at a time · {taken} used
              {locked && '. Archive one to add exercises, parts or a ladder.'}
            </Text>
          )
        )}
      </View>

      <BuilderDays draft={draft} note="Rest days are picked when you start." onChange={setDraft} />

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

import { usePreventRemove, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { t } from 'i18next';

import { exerciseText } from '@/workout/exercise-words';
import {
  autoName,
  FREE_COMPLEX_CHALLENGES,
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
    locked,
    fixed,
    onSave,
  } = useBuild();
  const router = useRouter();
  const colors = useColors();
  const [leaving, setLeaving] = useState(false);
  const saved = useRef(false);
  const [asking, setAsking] = useState<(() => void) | null>(null);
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
                    {t('challenges:builder.then', {
                      place: exerciseText(SETUP[placement].place).toLocaleLowerCase(),
                    })}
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
          label={t('challenges:builder.part')}
          icon="add"
          wide
          disabled={locked}
          onPress={() => router.push(BUILD.newPart)}
        />
        {fixed ? (
          <Text className="text-center font-sans text-sm text-muted">
            {t('challenges:builder.fixed')}
          </Text>
        ) : (
          taken !== null && (
            <Text className="text-center font-sans text-sm text-muted">
              {t(locked ? 'challenges:builder.freeLocked' : 'challenges:builder.free', {
                free: FREE_COMPLEX_CHALLENGES,
                taken,
              })}
            </Text>
          )
        )}
      </View>

      <BuilderDays draft={draft} from={from} restLocked={restLocked} onChange={setDraft} />

      <SwitchRow
        label={t('challenges:builder.restart')}
        note={
          draft.restartOnMiss
            ? t('challenges:builder.restartOn')
            : t('challenges:builder.restartOff')
        }
        value={draft.restartOnMiss}
        onChange={(on) => setDraft((d) => setRestartOnMiss(d, on))}
      />

      {asking && (
        <ConfirmDialog
          title={t('challenges:builder.discardTitle')}
          text={t('challenges:builder.discardText')}
          action={t('challenges:builder.discard')}
          cancel={t('challenges:builder.keepEditing')}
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

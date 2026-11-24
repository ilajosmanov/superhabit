import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { pageStatus, people, potWords, waitingRules } from '@/arenas/arena-view';
import type { Detail } from '@/arenas/contract';
import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';

import { Rules } from './arena-row';
import { PeopleList } from './people';

export function ArenaPageBody({ detail, children }: { detail: Detail; children?: ReactNode }) {
  const colors = useColors();
  const waiting = detail.state === 'waiting';
  const out = detail.you.status === 'out';
  const runningIn = detail.state === 'running' && !out;
  const judging = detail.state === 'judging' && !out;
  const fixed = detail.days !== null;
  return (
    <>
      {!runningIn && (
        <View className="-mt-5 flex-row items-center gap-2">
          {waiting && <View className="size-1.5 rounded-full bg-accent" />}
          <Text className="font-label text-xs tracking-widest text-muted">
            {pageStatus(detail)}
          </Text>
        </View>
      )}

      {out && (
        <View className="flex-row items-start gap-3.5 rounded-[20px] bg-surface p-4">
          <Icon name="heart_broken" size={24} color={colors.warn} />
          <View className="flex-1 gap-1.5">
            <Text className="font-sans text-base text-chalk">
              {`You missed day ${detail.people.find((p) => p.you)?.outDay ?? detail.day ?? 0}`}
            </Text>
            <Text className="font-sans text-sm leading-normal text-muted">
              {detail.stake > 0
                ? `Your ${detail.stake} went to the pot. You can still see how it ends.`
                : 'You can still see how it ends.'}
            </Text>
          </View>
        </View>
      )}

      {judging && (
        <View className="flex-row items-start gap-3.5 rounded-[20px] bg-surface p-4">
          <Icon name="hourglass_top" size={24} color={colors.muted} />
          <View className="flex-1 gap-1.5">
            <Text className="font-sans text-base text-chalk">The last day is over</Text>
            <Text className="font-sans text-sm leading-normal text-muted">
              The result comes once everyone's last day is counted.
            </Text>
          </View>
        </View>
      )}

      {children}

      <View className="gap-4 border-t border-line pt-6">
        <View className="flex-row">
          <View
            accessible
            accessibilityLabel={
              waiting
                ? `${detail.joined} of ${detail.size} joined`
                : `${detail.stillIn} of ${detail.joined} still in`
            }
            className="flex-1 gap-1"
          >
            <View className="flex-row items-end">
              <Text
                maxFontSizeMultiplier={1}
                className="font-sans text-7xl font-extralight leading-numeral tracking-tighter text-chalk"
              >
                {waiting ? detail.joined : detail.stillIn}
              </Text>
              <Text className="pb-1 font-sans text-3xl font-extralight text-muted">
                /{waiting ? detail.size : detail.joined}
              </Text>
            </View>
            <Text className="font-label text-xs tracking-widest text-muted">
              {waiting ? 'JOINED' : fixed ? 'STILL IN' : 'LEFT'}
            </Text>
          </View>
          <View
            accessible
            accessibilityLabel={`${detail.pot} karma in the pot`}
            className="flex-1 gap-1"
          >
            <Text
              maxFontSizeMultiplier={1}
              className="font-sans text-7xl font-extralight leading-numeral tracking-tighter text-chalk"
            >
              {detail.pot}
            </Text>
            <Text className="font-label text-xs tracking-widest text-muted">KARMA IN THE POT</Text>
          </View>
        </View>
        <Text className="font-sans text-base leading-normal text-soft">{potWords(detail)}</Text>
      </View>

      {waiting && <Rules rules={waitingRules(detail)} />}

      <PeopleList
        title={waiting ? 'JOINED' : 'PEOPLE'}
        right={waiting ? `UP TO ${detail.size}` : detail.state === 'judging' ? '' : 'TODAY'}
        rows={people(detail)}
      />
    </>
  );
}

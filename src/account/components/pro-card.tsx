import { useRouter } from 'expo-router';
import { Linking, Platform, Text, View } from 'react-native';

import type { Pro } from '@/account/store';
import { Tag } from '@/components/tag';
import { TonalButton } from '@/components/tonal-button';
import { useToday } from '@/components/today';
import { daysBetween, today as dayOf } from '@/lib/day';

const STORE = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';

/** "16 Nov 2027", in the phone's language. */
const dateWords = (iso: string) =>
  new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * What the card says for a plan: a tag, a line on when it renews or ends, and a note under it. Without a
 * plan or an end it says only that you are on Pro.
 */
function words({ plan, trial, until, renews }: Pro, today: string) {
  if (!until) return { tag: 'PRO', line: "You're on Pro." };
  const date = dateWords(until);
  if (trial) {
    const left = Math.max(0, daysBetween(today, dayOf(new Date(until))));
    return {
      tag: `FREE TRIAL · ${left === 0 ? 'ENDS TODAY' : `${left} ${left === 1 ? 'DAY' : 'DAYS'} LEFT`}`,
      line: renews
        ? `Your free trial ends ${left === 0 ? 'today' : `on ${date}`}; then it renews unless you cancel.`
        : `Your free trial ends ${left === 0 ? 'today' : `on ${date}`}, and Pro with it.`,
    };
  }
  return {
    tag: plan?.toUpperCase() ?? 'PRO',
    line: renews ? `Renews on ${date}.` : `Ends on ${date}.`,
    note: renews ? `Cancel any time in ${STORE}; Pro stays until then.` : 'Pro stays until then.',
  };
}

/**
 * Profile's Pro card, under who you are (board 34d). Free: what Pro adds and the way to the paywall; on Pro:
 * when it renews or ends, the switch from monthly to yearly, and the store's page to manage it.
 */
export function ProCard({ pro }: { pro: Pro | null }) {
  const router = useRouter();
  const today = useToday();
  const { tag, line, note }: { tag?: string; line: string; note?: string } = pro
    ? words(pro, today)
    : {
        line: 'Sync across phones, every challenge you build, and streak freezes.',
        note: 'Yearly or monthly.',
      };
  const manage = pro?.manage;
  return (
    <View className="items-start gap-1.5 rounded-2xl bg-surface p-4">
      <View className="flex-row items-center gap-2">
        <Text accessibilityRole="header" className="font-label text-xs tracking-widest text-mark">
          REPREPGO PRO
        </Text>
        {tag && <Tag label={tag} />}
      </View>
      <Text className="font-sans text-base text-chalk">{line}</Text>
      {note && <Text className="font-sans text-sm text-muted">{note}</Text>}
      {!pro ? (
        <View className="mt-2">
          <TonalButton
            label="See Pro"
            icon="all_inclusive"
            onPress={() => router.push({ pathname: '/pro', params: { from: 'profile' } })}
          />
        </View>
      ) : (
        (manage || pro.plan === 'monthly') && (
          <View className="mt-2 flex-row flex-wrap gap-2">
            {pro.plan === 'monthly' && (
              <TonalButton
                label="Switch to yearly"
                icon="event_repeat"
                onPress={() => router.push({ pathname: '/pro', params: { from: 'switch' } })}
              />
            )}
            {manage && (
              <TonalButton
                label={`Manage in ${STORE}`}
                icon="open_in_new"
                onPress={() => void Linking.openURL(manage)}
              />
            )}
          </View>
        )
      )}
    </View>
  );
}

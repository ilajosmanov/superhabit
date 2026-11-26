import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/components/colors';
import { Icon } from '@/components/icon';
import type { Tier } from '@/arenas/contract';

const styles = StyleSheet.create({
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  you: { marginHorizontal: -12, paddingHorizontal: 12, borderRadius: 12, borderTopWidth: 0 },
  face: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anonymous: { borderStyle: 'dashed' },
  rosette: { position: 'absolute', left: -4, bottom: -4, borderRadius: 10 },
  body: { flex: 1, minWidth: 0, gap: 4 },
});

export function TierRosette({ tier, size = 19 }: { tier: Tier; size?: number }) {
  const colors = useColors();
  return <Icon name="workspace_premium" size={size} color={colors[tier]} filled />;
}

function Face({
  initials,
  tier,
  ring,
  anonymous = false,
}: {
  initials: string | null;
  tier: Tier | null;
  ring: string;
  anonymous?: boolean;
}) {
  const colors = useColors();
  return (
    <View>
      <View style={[styles.face, anonymous && styles.anonymous, { borderColor: ring }]}>
        {initials === null ? (
          <Icon name="pets" size={18} color={colors.soft} />
        ) : (
          <Text className="font-sans text-sm text-soft">{initials}</Text>
        )}
      </View>
      {tier && (
        <View style={[styles.rosette, { backgroundColor: colors.ground }]}>
          <TierRosette tier={tier} size={16} />
        </View>
      )}
    </View>
  );
}

export type PersonRow = {
  key: string;
  name: string;
  initials: string | null;
  alias: boolean;
  tier: Tier | null;
  you: boolean;
  out: boolean;
  sub: string;
  label: string;
};

export function PeopleList({
  title,
  right,
  rows,
}: {
  title: string;
  right: string;
  rows: readonly PersonRow[];
}) {
  const colors = useColors();
  return (
    <View>
      <View className="flex-row justify-between pb-3">
        <Text accessibilityRole="header" className="font-label text-xs tracking-widest text-muted">
          {title}
        </Text>
        <Text className="font-label text-xs tracking-widest text-muted">{right}</Text>
      </View>
      {rows.map((row, i) => (
        <View
          key={row.key}
          accessible
          accessibilityLabel={row.label}
          style={[
            styles.row,
            { borderColor: i > 0 && (row.you || rows[i - 1].you) ? 'transparent' : colors.line },
            row.you && [styles.you, { backgroundColor: colors.surface }],
          ]}
        >
          <Face
            initials={row.initials}
            tier={row.tier}
            ring={row.you ? colors.accent : row.alias ? colors.edge : colors.line}
            anonymous={row.alias}
          />
          <View style={styles.body}>
            <Text
              numberOfLines={1}
              className="font-sans text-lg"
              style={{ color: row.out ? colors.muted : colors.chalk }}
            >
              {row.name}
            </Text>
            <Text className="font-label text-xs tracking-widest text-muted">{row.sub}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

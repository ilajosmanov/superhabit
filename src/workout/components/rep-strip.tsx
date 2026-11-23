import Svg, { Path, Rect } from 'react-native-svg';
import { t } from 'i18next';

import { dark as colors } from '@/theme';
import type { Attempt } from '@/workout/plan/results';

import { depthAt, depthText, type Gauge } from '@/lib/depth';

const H = 28;
const GAP = 6;
const MAX_WIDTH = 192;

export function RepStrip({
  attempts,
  gauge,
  bar = 10,
}: {
  attempts: readonly Attempt[];
  gauge: Gauge;
  bar?: number;
}) {
  const bars = attempts.filter(
    (attempt): attempt is Attempt & { depth: number } => attempt.depth !== null,
  );
  if (!bars.length) return null;
  const step = bar + GAP;
  const width = bars.length * step;
  const line = H - depthAt(gauge.down, gauge) * H;
  const said = bars
    .map(({ counted, depth }) =>
      counted ? depthText(depth) : t('workout:strip.noRep', { depth: depthText(depth) }),
    )
    .join(', ');
  return (
    <Svg
      width={Math.min(width, MAX_WIDTH)}
      height={H}
      viewBox={`0 0 ${width} ${H}`}
      preserveAspectRatio="none"
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('workout:strip.label', { count: bars.length, depths: said })}
    >
      {bars.map(({ counted, depth }, i) => {
        const h = Math.max(2, depthAt(depth, gauge) * H);
        return (
          <Rect
            key={i}
            x={i * step}
            y={H - h}
            width={bar}
            height={h}
            rx={2}
            fill={counted ? colors.accent : colors.warn}
          />
        );
      })}
      <Path
        d={`M0 ${line}H${width}`}
        stroke={colors.chalk}
        strokeWidth={1}
        strokeDasharray="2 2"
        strokeOpacity={0.6}
      />
    </Svg>
  );
}

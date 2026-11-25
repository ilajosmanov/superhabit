import * as Sentry from '@sentry/react-native';
import { Image, Text, View } from 'react-native';

import { useColors } from './colors';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');

const BOX = { small: 'size-8', medium: 'size-16', large: 'size-24' } as const;
const LETTERS = { small: 'text-xs', medium: 'text-2xl', large: 'text-[32px]' } as const;

export function Avatar({
  name,
  image,
  size = 'medium',
  lit = false,
}: {
  name: string;
  image: string | null;
  size?: 'small' | 'medium' | 'large';
  lit?: boolean;
}) {
  const colors = useColors();
  return (
    <Sentry.Mask>
      <View
        importantForAccessibility="no-hide-descendants"
        className={`${BOX[size]} items-center justify-center overflow-hidden rounded-full border bg-surface`}
        style={{ borderColor: lit ? colors.accent : colors.line }}
      >
        <Text className={`font-sans font-light text-soft ${LETTERS[size]}`}>{initials(name)}</Text>
        {image && <Image source={{ uri: image }} className="absolute inset-0" resizeMode="cover" />}
      </View>
    </Sentry.Mask>
  );
}

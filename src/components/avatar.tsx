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

export function Avatar({
  name,
  image,
  small = false,
  large = false,
  lit = false,
}: {
  name: string;
  image: string | null;
  small?: boolean;
  large?: boolean;
  lit?: boolean;
}) {
  const colors = useColors();
  return (
    <Sentry.Mask>
      <View
        importantForAccessibility="no-hide-descendants"
        className={`${large ? 'size-24' : small ? 'size-8' : 'size-16'} items-center justify-center overflow-hidden rounded-full border bg-surface`}
        style={{ borderColor: lit ? colors.accent : colors.line }}
      >
        <Text
          className={`font-sans font-light text-soft ${large ? 'text-[32px]' : small ? 'text-xs' : 'text-2xl'}`}
        >
          {initials(name)}
        </Text>
        {image && <Image source={{ uri: image }} className="absolute inset-0" resizeMode="cover" />}
      </View>
    </Sentry.Mask>
  );
}

import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import light from 'expo-symbols/androidWeights/light';
import { MaterialSymbols_400Regular_Filled } from '@expo-google-fonts/material-symbols/400Regular_Filled';

import { useColors } from './colors';

const SF: Partial<Record<AndroidSymbol, SFSymbol>> = {
  ac_unit: 'snowflake',
  accessibility_new: 'figure.arms.open',
  add: 'plus',
  all_inclusive: 'infinity',
  archive: 'archivebox',
  arrow_downward: 'arrow.down',
  arrow_forward: 'arrow.right',
  arrow_upward: 'arrow.up',
  build: 'wrench.and.screwdriver',
  calendar_month: 'calendar',
  call_split: 'arrow.triangle.branch',
  cameraswitch: 'arrow.triangle.2.circlepath.camera',
  campaign: 'megaphone',
  chat_bubble: 'bubble.left',
  check: 'checkmark',
  chevron_right: 'chevron.right',
  close: 'xmark',
  cloud_off: 'icloud.slash',
  cloud_upload: 'icloud.and.arrow.up',
  contrast: 'circle.lefthalf.filled',
  create: 'pencil',
  delete: 'trash',
  download: 'arrow.down.circle',
  edit: 'pencil',
  error: 'exclamationmark.circle',
  event_repeat: 'calendar.badge.clock',
  flag: 'flag',
  help: 'questionmark.circle',
  home: 'house',
  info: 'info.circle',
  key: 'key',
  language: 'globe',
  lock: 'lock',
  login: 'rectangle.portrait.and.arrow.right',
  logout: 'rectangle.portrait.and.arrow.right',
  model_training: 'brain',
  open_in_full: 'arrow.up.left.and.arrow.down.right',
  open_in_new: 'arrow.up.right.square',
  pause: 'pause',
  person: 'person',
  play_arrow: 'play',
  policy: 'checkmark.shield',
  radio_button_checked: 'checkmark.circle.fill',
  radio_button_unchecked: 'circle',
  record_voice_over: 'person.wave.2',
  refresh: 'arrow.clockwise',
  remove: 'minus',
  repeat: 'repeat',
  scatter_plot: 'circle.grid.cross',
  schedule: 'clock',
  screen_rotation: 'rectangle.portrait.rotate',
  share: 'square.and.arrow.up',
  signal_cellular_alt: 'cellularbars',
  smartphone: 'iphone',
  stairs: 'stairs',
  stay_current_landscape: 'iphone.landscape',
  stay_current_portrait: 'iphone',
  swap_horiz: 'arrow.left.arrow.right',
  toggle_off: 'switch.2',
  trending_up: 'chart.line.uptrend.xyaxis',
  tune: 'slider.horizontal.3',
  videocam: 'video',
  videocam_off: 'video.slash',
  visibility_off: 'eye.slash',
  volume_off: 'speaker.slash',
  volume_up: 'speaker.wave.2',
  wifi_off: 'wifi.slash',
  workspace_premium: 'rosette',
};

const FILLED = {
  name: 'MaterialSymbols_400Regular_Filled',
  font: MaterialSymbols_400Regular_Filled,
};

const SF_FILLED: Partial<Record<AndroidSymbol, SFSymbol>> = { workspace_premium: 'medal.fill' };

export const sfSymbol = (name: AndroidSymbol): SFSymbol => SF[name] ?? 'circle';

export function Icon({
  name,
  size = 24,
  color: given,
  filled = false,
}: {
  name: AndroidSymbol;
  size?: number;
  color?: string;
  filled?: boolean;
}) {
  const colors = useColors();
  const color = given ?? colors.chalk;
  return (
    <SymbolView
      name={{ android: name, ios: filled ? (SF_FILLED[name] ?? sfSymbol(name)) : sfSymbol(name) }}
      weight={{ ios: 'light', android: filled ? FILLED : light }}
      size={size}
      tintColor={color}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    />
  );
}

import { View, type ViewProps } from 'react-native';
import type { ComponentType } from 'react';

export const PlainView: ComponentType<Omit<ViewProps, 'className'>> = View;

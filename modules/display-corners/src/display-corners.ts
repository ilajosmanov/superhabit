import { requireNativeModule } from 'expo';

export type Corners = {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
};

const native = requireNativeModule<{ corners(): Promise<Corners | null> }>('DisplayCorners');

export const displayCorners = () => native.corners().catch(() => null);

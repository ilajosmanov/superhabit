import { requireOptionalNativeModule } from 'expo';

export type RobotSignals = {
  installer: string | null;
  initiator: string | null;
};

const native = requireOptionalNativeModule<{
  testLab: boolean;
  signals(): RobotSignals | null;
}>('TestLab');

export const testLab = native?.testLab === true;

export const robotSignals = (): RobotSignals | null => native?.signals() ?? null;

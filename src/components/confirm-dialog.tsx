import {
  AlertDialog,
  Host,
  Text as ComposeText,
  TextButton as ComposeTextButton,
} from '@expo/ui/jetpack-compose';
import { useTranslation } from 'react-i18next';

import { COMPOSE_LABEL } from '@/theme';
import { useColors } from './colors';

export function ConfirmDialog({
  title,
  text,
  action,
  warn = true,
  cancel,
  disabled = false,
  onConfirm,
  onCancel,
  onDismiss = onCancel,
}: {
  title: string;
  text: string;
  action: string;
  warn?: boolean;
  cancel?: string;
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onDismiss?: () => void;
}) {
  const colors = useColors();
  const { t } = useTranslation();
  return (
    <Host matchContents style={{ position: 'absolute' }}>
      <AlertDialog
        onDismissRequest={onDismiss}
        colors={{
          containerColor: colors.surface,
          titleContentColor: colors.chalk,
          textContentColor: colors.soft,
        }}
      >
        <AlertDialog.Title>
          <ComposeText style={{ fontFamily: 'Geist', fontSize: 22 }}>{title}</ComposeText>
        </AlertDialog.Title>
        <AlertDialog.Text>
          <ComposeText style={{ fontFamily: 'Geist', fontSize: 15 }}>{text}</ComposeText>
        </AlertDialog.Text>
        <AlertDialog.ConfirmButton>
          <ComposeTextButton onClick={onConfirm} enabled={!disabled}>
            <ComposeText
              color={disabled ? colors.muted : warn ? colors.warn : colors.mark}
              style={COMPOSE_LABEL}
            >
              {action}
            </ComposeText>
          </ComposeTextButton>
        </AlertDialog.ConfirmButton>
        <AlertDialog.DismissButton>
          <ComposeTextButton onClick={onCancel} enabled={!disabled}>
            <ComposeText color={disabled ? colors.muted : colors.chalk} style={COMPOSE_LABEL}>
              {cancel ?? t('actions.cancel')}
            </ComposeText>
          </ComposeTextButton>
        </AlertDialog.DismissButton>
      </AlertDialog>
    </Host>
  );
}

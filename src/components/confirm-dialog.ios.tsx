import { Alert, Button, Host, Text } from '@expo/ui/swift-ui';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  title: string;
  text: string;
  action: string;
  warn?: boolean;
  cancel?: string;
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onDismiss?: () => void;
};

export function ConfirmDialog({ disabled = false, ...props }: Props) {
  return disabled ? null : <Showing {...props} />;
}

function Showing({
  title,
  text,
  action,
  warn = true,
  cancel,
  onConfirm,
  onCancel,
  onDismiss = onCancel,
}: Omit<Props, 'disabled'>) {
  const pressed = useRef(false);
  const { t } = useTranslation();
  return (
    <Host matchContents style={{ position: 'absolute' }}>
      <Alert
        title={title}
        isPresented
        onIsPresentedChange={(shown) => {
          if (!shown && !pressed.current) onDismiss();
        }}
      >
        <Alert.Trigger>
          <Text> </Text>
        </Alert.Trigger>
        <Alert.Actions>
          <Button
            label={cancel ?? t('actions.cancel')}
            role="cancel"
            onPress={() => {
              pressed.current = true;
              onCancel();
            }}
          />
          <Button
            label={action}
            role={warn ? 'destructive' : 'default'}
            onPress={() => {
              pressed.current = true;
              onConfirm();
            }}
          />
        </Alert.Actions>
        <Alert.Message>
          <Text>{text}</Text>
        </Alert.Message>
      </Alert>
    </Host>
  );
}

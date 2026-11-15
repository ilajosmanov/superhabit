import { Alert, Button, Host, Text } from '@expo/ui/swift-ui';
import { useRef } from 'react';

type Props = {
  title: string;
  text: string;
  /** The action button's word ("Leave", "Discard", "Save"). */
  action: string;
  /** The action can't be undone: it is red. */
  warn?: boolean;
  /** The other button's word. */
  cancel?: string;
  /** Its action is running: on iOS the alert is gone until it is asked again. */
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onDismiss?: () => void;
};

/**
 * iOS's alert for a choice: the action (destructive red when it can't be undone), and Cancel or another word.
 * iOS alerts have no tap outside, so `onDismiss` only runs if the system closes it.
 */
export function ConfirmDialog({ disabled = false, ...props }: Props) {
  // A press closes an iOS alert at once, so while its action runs (`disabled`) there is nothing to show; a
  // caller that asks again (an error) mounts a fresh alert. Android's dialog stays up, its buttons off.
  return disabled ? null : <Showing {...props} />;
}

/** One showing of the alert, mounted for as long as it is asked. */
function Showing({
  title,
  text,
  action,
  warn = true,
  cancel = 'Cancel',
  onConfirm,
  onCancel,
  onDismiss = onCancel,
}: Omit<Props, 'disabled'>) {
  // A button press also closes the alert; only a close without one is a dismissal.
  const pressed = useRef(false);
  return (
    // Out of the layout's flow: the alert draws over everything, but its host would take a slot.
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
            label={cancel}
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

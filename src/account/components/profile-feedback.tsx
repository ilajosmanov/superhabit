import { useState } from 'react';
import { t } from 'i18next';

import { FeedbackSheet } from '@/components/feedback-sheet';
import { TextButton } from '@/components/text-button';

export function ProfileFeedback() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TextButton
        icon="chat_bubble"
        label={t('account:feedback.open')}
        onPress={() => setOpen(true)}
      />
      <FeedbackSheet
        open={open}
        onClose={() => setOpen(false)}
        words={{
          kicker: t('account:feedback.kicker'),
          title: t('account:feedback.title'),
          lede: t('account:feedback.lede'),
          placeholder: t('account:feedback.placeholder'),
        }}
        note={t('account:feedback.note')}
        draft={(message) => ({ source: 'profile', message })}
      />
    </>
  );
}

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FeedbackSheet } from '@/components/feedback-sheet';
import { TextButton } from '@/components/text-button';

export function CrashFeedback() {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const { t } = useTranslation();
  return (
    <>
      <TextButton
        wide
        label={sent ? t('crash.thanks') : t('crash.send')}
        disabled={sent}
        onPress={() => setOpen(true)}
      />
      <FeedbackSheet
        open={open}
        onClose={() => setOpen(false)}
        words={{
          kicker: t('crash.kicker'),
          title: t('crash.question'),
          lede: t('crash.lede'),
          placeholder: t('crash.placeholder'),
        }}
        note={t('crash.note')}
        draft={(message) => ({ source: 'crash', message, afterError: true })}
        onSent={() => setSent(true)}
      />
    </>
  );
}

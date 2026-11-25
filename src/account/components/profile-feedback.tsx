import { useState } from 'react';

import { FeedbackSheet } from '@/components/feedback-sheet';
import { SettingsRow } from '@/components/settings';

const WORDS = {
  kicker: 'SHARE FEEDBACK',
  title: 'What should we make better?',
  lede: 'Something broken, missing or just right? Say it in your own words.',
  placeholder: 'I wish it…',
};

export function ProfileFeedback() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SettingsRow
        icon="chat_bubble"
        label="Share feedback"
        trail="open"
        onPress={() => setOpen(true)}
      />
      <FeedbackSheet
        open={open}
        onClose={() => setOpen(false)}
        words={WORDS}
        note="Your app version and phone model go with it."
        draft={(message) => ({ source: 'profile', message })}
      />
    </>
  );
}

import { describe, expect, it } from 'vite-plus/test';

import { invite } from './__fixtures__/arenas';
import { inviteView } from './invite-view';

describe('arena link page', () => {
  it('says when the pot splits and why you cannot join', () => {
    expect(inviteView(invite()).rules[1].text).toBe(
      'Once everyone else is out, the last one in takes the pot. Everyone still in on 28 December splits it; if nobody drops, everyone keeps their 50.',
    );
    expect(inviteView(invite({ days: 7, endless: true })).rules[1].text).toBe(
      'The 7-day challenge repeats until one is still in, 90 days at most (until 7 March). The last one standing takes the pot; if more are left, they split it.',
    );
    expect(inviteView(invite()).action).toBe('Join · stake 50');
    expect(inviteView(invite({ problem: 'karma', free: 30 })).note).toBe(
      'You need 50 free karma. Every day you train adds 10.',
    );
    expect(inviteView(invite({ problem: 'started' })).action).toBe('Joining closed');
  });

  it('asks an anonymous reader to sign in instead of offering Join', () => {
    expect(inviteView(invite({ problem: 'signIn' }))).toMatchObject({
      signIn: true,
      open: false,
      note: 'Sign in with Google to join.',
    });
  });

  it('asks a signed-in reader without a nickname to pick one before joining', () => {
    expect(inviteView(invite({ problem: 'nickname' }))).toMatchObject({
      nickname: true,
      open: false,
      note: 'Pick a nickname to join. The others in the arena see it.',
    });
  });

  it('shows how far a started arena is, and whether it is public', () => {
    const started = inviteView(invite({ state: 'running', day: 1, stillIn: 3, public: false }));
    expect(started.facts[0]).toEqual({ label: 'STARTED', value: 'Day 1', unit: '3 STILL IN' });
    expect(started.kicker).toBe('PRIVATE · BY LINK');
    expect(inviteView(invite()).kicker).toBe('PUBLIC ARENA');
  });

  it('keeps Join open after a join that lost a race, and lets the read after a refusal say whether it is full', () => {
    expect(inviteView(invite(), { problem: 'busy' })).toMatchObject({
      open: true,
      note: 'Something changed at the same time. Try again.',
    });
    expect(inviteView(invite({ problem: 'full' }), { problem: 'full' })).toMatchObject({
      open: false,
      full: true,
      note: 'This arena is full.',
    });
    expect(inviteView(invite(), { problem: 'full' })).toMatchObject({
      open: true,
      full: false,
      note: null,
    });
  });
});

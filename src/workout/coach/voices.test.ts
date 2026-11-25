import { describe, expect, it } from 'vite-plus/test';

import { coachVoices, keptVoice } from './voices';

const ios = (identifier: string, name: string, language: string, quality = 'Default') => ({
  identifier,
  name,
  language,
  quality,
});
const android = (identifier: string, quality = 'Default') => ({
  identifier,
  name: identifier,
  language: identifier.startsWith('de-at') ? 'de-AT' : 'de-DE',
  quality,
});

const IPHONE = [
  ios('com.apple.voice.compact.de-DE.Anna', 'Anna', 'de-DE'),
  ios('com.apple.voice.premium.de-DE.Anna', 'Anna', 'de-DE'),
  ios('com.apple.voice.enhanced.de-DE.Helena', 'Helena', 'de-DE', 'Enhanced'),
  ios('com.apple.eloquence.de-DE.Eddy', 'Eddy', 'de-DE'),
  ios('com.apple.speech.synthesis.voice.Bells', 'Bells', 'en-US'),
  ios('com.apple.voice.compact.en-US.Samantha', 'Samantha', 'en-US'),
  ios('com.apple.voice.compact.de-CH.Yannick', 'Yannick', 'de-CH'),
];

describe('coachVoices', () => {
  it('keeps the language, hides novelty voices, and puts the regional best first', () => {
    expect(coachVoices('de', IPHONE).map((voice) => [voice.id, voice.tier])).toEqual([
      ['com.apple.voice.premium.de-DE.Anna', 'premium'],
      ['com.apple.voice.enhanced.de-DE.Helena', 'enhanced'],
      ['com.apple.voice.compact.de-DE.Anna', 'standard'],
      ['com.apple.voice.compact.de-CH.Yannick', 'standard'],
    ]);
  });

  it('numbers Android voices, whose names are only ids, and drops network ones', () => {
    const voices = coachVoices('de', [
      android('de-de-x-deb-network'),
      android('de-de-x-deb-local'),
      android('de-de-x-nfh-local', 'Enhanced'),
      android('de-DE-language'),
      android('de-at-x-ats-local'),
    ]);
    expect(voices.map((voice) => [voice.id, voice.name, voice.number, voice.tag])).toEqual([
      ['de-de-x-nfh-local', null, 1, 'de-DE'],
      ['de-de-x-deb-local', null, 2, 'de-DE'],
      ['de-at-x-ats-local', null, 3, 'de-AT'],
    ]);
  });

  it('reads Android tags with underscores', () => {
    expect(coachVoices('uk', [ios('uk-ua-x-hfd-local', 'uk-ua-x-hfd-local', 'uk_UA')])[0].tag).toBe(
      'uk-UA',
    );
  });

  it('finds nothing for a language the phone lacks', () => {
    expect(coachVoices('uk', IPHONE)).toEqual([]);
  });
});

describe('keptVoice', () => {
  it('forgets a kept voice the phone no longer has', () => {
    const voices = coachVoices('de', IPHONE);
    expect(keptVoice(voices, 'com.apple.voice.enhanced.de-DE.Helena')?.name).toBe('Helena');
    expect(keptVoice(voices, 'com.apple.voice.premium.de-DE.Petra')).toBeNull();
    expect(keptVoice(voices, null)).toBeNull();
  });
});

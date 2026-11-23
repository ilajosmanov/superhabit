import { describe, expect, it } from 'vite-plus/test';

import { voiceFor } from './voice';

describe('voiceFor', () => {
  it('asks for the regional voice when the phone lists none yet', () => {
    expect(voiceFor('pt', [])).toBe('pt-PT');
  });

  it('keeps the regional voice when the phone has it', () => {
    expect(voiceFor('es', [{ language: 'es-MX' }, { language: 'es-ES' }])).toBe('es-ES');
  });

  it('reads Android tags with underscores', () => {
    expect(voiceFor('uk', [{ language: 'uk_UA' }])).toBe('uk-UA');
  });

  it('falls back to another voice of the same language', () => {
    expect(voiceFor('pt', [{ language: 'en-US' }, { language: 'pt-BR' }])).toBe('pt-BR');
  });

  it('finds no voice when the language is missing', () => {
    expect(voiceFor('uk', [{ language: 'en-US' }, { language: 'de-DE' }])).toBeNull();
  });
});

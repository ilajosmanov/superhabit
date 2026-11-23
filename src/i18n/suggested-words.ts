import { flatWord } from './flat';

export const suggestedName = (english: string, lng?: string) =>
  flatWord('suggested', english, lng) ?? english;

export const suggestedAbout = (name: string, english: string) =>
  flatWord('suggested', `about:${name}`) ?? english;

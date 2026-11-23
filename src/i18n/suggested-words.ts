import { flatWord } from './flat';

export const suggestedName = (english: string) => flatWord('suggested', english) ?? english;

export const suggestedAbout = (name: string, english: string) =>
  flatWord('suggested', `about:${name}`) ?? english;

/** Whole seconds as minutes and seconds: 312 -> "5:12". */
export const mss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Minutes as hours and minutes in a mono label: 655 -> "10 H 55 M", 42 -> "42 M". */
export const hoursMinutes = (min: number) => {
  const h = Math.floor(min / 60);
  return h > 0 ? `${h} H ${min % 60} M` : `${min} M`;
};

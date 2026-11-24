export const NICKNAME = /^[a-z][a-z0-9._]{2,19}$/i;

export const nicknameShape = (name: string) =>
  name.length < 3
    ? 'short'
    : name.length > 20
      ? 'long'
      : NICKNAME.test(name)
        ? null
        : /^[a-z]/i.test(name)
          ? 'characters'
          : 'start';

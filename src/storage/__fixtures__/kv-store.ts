const items = new Map<string, string>();

export default {
  getItemSync: (key: string) => items.get(key) ?? null,
  setItemSync: (key: string, value: string) => void items.set(key, value),
  removeItemSync: (key: string) => void items.delete(key),
  clear: () => items.clear(),
};

const replans = new Set<() => void>();

export function onReplan(replan: () => void) {
  replans.add(replan);
  return () => {
    replans.delete(replan);
  };
}

export function replanReminders() {
  for (const replan of replans) replan();
}

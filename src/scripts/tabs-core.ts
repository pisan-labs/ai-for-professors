// Keyboard behaviour for the tabs on discipline pages, kept pure so it can be
// unit-tested. Follows the WAI-ARIA tabs pattern with automatic activation.

/** The tab index to move to after a key press, or null if the key does nothing. */
export function nextTab(current: number, key: string, count: number): number | null {
  if (count < 1) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** Which tab to show first: the remembered one if it still exists, else the first. */
export function initialTab(ids: string[], remembered: string | null, hashTarget: string | null): number {
  if (hashTarget) {
    const i = ids.indexOf(hashTarget);
    if (i >= 0) return i;
  }
  if (remembered) {
    const i = ids.indexOf(remembered);
    if (i >= 0) return i;
  }
  return 0;
}

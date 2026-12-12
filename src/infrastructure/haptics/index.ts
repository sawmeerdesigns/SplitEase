import * as Haptics from 'expo-haptics';

/**
 * One vocabulary of touch feedback for the whole app. Subtle for ordinary taps, stronger for
 * confirmations and finished tasks, so every action feels acknowledged without buzzing constantly.
 * Failures are swallowed: a device without a taptic engine just stays quiet.
 */
const quiet = (p: Promise<unknown>) => void p.catch(() => {});

export const haptics = {
  /** A button or card press. */
  tap: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Choosing between options: a pill, a tick, a switch, a tab. */
  select: () => quiet(Haptics.selectionAsync()),
  /** Something was saved, settled or confirmed. */
  success: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something needs attention before it can go ahead. */
  warn: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  /** Something failed. */
  error: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};

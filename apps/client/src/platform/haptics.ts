import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

let enabled = true;

const canUseHaptics = (): boolean => {
  if (!enabled) return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export const haptics = {
  setEnabled(value: boolean): void {
    enabled = value;
  },

  isEnabled(): boolean {
    return enabled;
  },

  impactLight(): void {
    if (!canUseHaptics()) return;
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  },

  impactMedium(): void {
    if (!canUseHaptics()) return;
    void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
  },

  impactHeavy(): void {
    if (!canUseHaptics()) return;
    void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
  },

  notifySuccess(): void {
    if (!canUseHaptics()) return;
    void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  },

  notifyWarning(): void {
    if (!canUseHaptics()) return;
    void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
  },

  notifyError(): void {
    if (!canUseHaptics()) return;
    void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
  },
};

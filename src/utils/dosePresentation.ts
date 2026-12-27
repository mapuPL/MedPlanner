import { DoseItem, formatLocalDate } from './medicationLogic';

export type DoseTimingTone = 'neutral' | 'teal' | 'emerald' | 'amber' | 'rose' | 'slate';

export interface DoseTimingPresentation {
  label: string;
  shortBadge: string;
  tone: DoseTimingTone;
  isLate: boolean;
}

function parseTimeToMinutes(timeStr: string): number {
  const parts = timeStr.split(':');
  const h = parseInt(parts[0] || '0', 10);
  const m = parseInt(parts[1] || '0', 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function formatMinutesDelta(absMinutes: number): string {
  const total = Math.max(1, Math.round(absMinutes));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} godz.`;
  return `${hours} godz. ${mins} min`;
}

export function formatDoseTimingPresentation(
  dose: DoseItem,
  todayStr: string = formatLocalDate(),
  now: Date = new Date()
): DoseTimingPresentation {
  if (dose.status === 'taken') {
    return {
      label: dose.takenAt ? `Przyjęte o ${dose.takenAt}` : 'Przyjęte',
      shortBadge: 'Przyjęte',
      tone: 'emerald',
      isLate: false,
    };
  }

  if (dose.status === 'skipped') {
    return {
      label: 'Pominięte',
      shortBadge: 'Pominięte',
      tone: 'slate',
      isLate: false,
    };
  }

  if (dose.status === 'snoozed' && dose.snoozedUntil) {
    return {
      label: `Odłożona do ${dose.snoozedUntil} (była ${dose.time})`,
      shortBadge: 'Odłożone',
      tone: 'amber',
      isLate: false,
    };
  }

  if (dose.date < todayStr) {
    return {
      label: `Zaległa z ${dose.date}`,
      shortBadge: 'Zaległa',
      tone: 'rose',
      isLate: true,
    };
  }

  if (dose.date > todayStr) {
    return {
      label: 'Zaplanowana',
      shortBadge: 'Do przyjęcia',
      tone: 'neutral',
      isLate: false,
    };
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const schedMinutes = parseTimeToMinutes(dose.time);
  const diff = nowMinutes - schedMinutes;

  if (diff > 15) {
    return {
      label: `Spóźniona o ${formatMinutesDelta(diff)}`,
      shortBadge: 'Spóźniona',
      tone: diff >= 60 ? 'rose' : 'amber',
      isLate: true,
    };
  }

  if (diff >= -5) {
    return {
      label: 'Teraz',
      shortBadge: 'Teraz',
      tone: 'teal',
      isLate: false,
    };
  }

  return {
    label: `Za ${formatMinutesDelta(-diff)}`,
    shortBadge: 'Do przyjęcia',
    tone: 'neutral',
    isLate: false,
  };
}

export function isFutureDoseItem(
  dose: DoseItem,
  todayStr: string = formatLocalDate(),
  now: Date = new Date()
): boolean {
  if (dose.date > todayStr) return true;
  if (dose.date < todayStr) return false;
  const effectiveTime = dose.status === 'snoozed' && dose.snoozedUntil ? dose.snoozedUntil : dose.time;
  const schedMinutes = parseTimeToMinutes(effectiveTime);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return schedMinutes - nowMinutes > 60;
}

export function polishPlural(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(count);
  if (n === 1) return `${count} ${one}`;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
    return `${count} ${few}`;
  }
  return `${count} ${many}`;
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Central 12-Hour (ص / م) Time Utilities for NurseShift
 * Enforces strict 12-hour Arabic formatting (ص = صباحاً, م = مساءً) across all UI, exports, medications, and WhatsApp messages.
 */

export type Meridiem = 'ص' | 'م';

export interface ParsedTime {
  hour24: number;
  minute: number;
  hour12: number;
  meridiem: Meridiem;
}

/**
 * Parses either 24h ("14:00", "00:30", "8:00") or 12h ("2:00م", "12:00 ص", "8:00 صباحاً") into normalized components.
 */
export function parseTimeComponents(timeStr?: string | null): ParsedTime {
  if (!timeStr || typeof timeStr !== 'string') {
    return { hour24: 14, minute: 0, hour12: 2, meridiem: 'م' };
  }

  const trimmed = timeStr.trim();
  const isPM = /م|مساء|pm/i.test(trimmed);
  const isAM = /ص|صباح|فجر|am/i.test(trimmed);

  // Extract digits
  const match = trimmed.match(/(\d{1,2})\s*:\s*(\d{1,2})/);
  let rawHour = 14;
  let minute = 0;

  if (match) {
    rawHour = parseInt(match[1], 10);
    minute = parseInt(match[2], 10);
  } else {
    const singleHourMatch = trimmed.match(/(\d{1,2})/);
    if (singleHourMatch) {
      rawHour = parseInt(singleHourMatch[1], 10);
    }
  }

  minute = Math.min(59, Math.max(0, isNaN(minute) ? 0 : minute));
  let hour24 = Math.min(23, Math.max(0, isNaN(rawHour) ? 0 : rawHour));

  if (isPM) {
    if (hour24 < 12) hour24 += 12;
  } else if (isAM) {
    if (hour24 === 12) hour24 = 0;
  }

  const meridiem: Meridiem = hour24 >= 12 ? 'م' : 'ص';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  return { hour24, minute, hour12, meridiem };
}

/**
 * Converts any time string into strict 12-hour Arabic format: e.g. "2:00م", "8:00ص", "12:00ص"
 */
export function formatTime12h(
  timeStr?: string | null,
  options?: { withMidnightNoonContext?: boolean; spaceBeforeMeridiem?: boolean }
): string {
  if (!timeStr || !timeStr.trim()) return 'غير محدد';
  const { hour24, hour12, minute, meridiem } = parseTimeComponents(timeStr);
  const minStr = minute.toString().padStart(2, '0');
  const sep = options?.spaceBeforeMeridiem ? ' ' : '';
  const base = `${hour12}:${minStr}${sep}${meridiem}`;

  if (options?.withMidnightNoonContext) {
    if (hour24 === 0 && minute === 0) return `${base} (منتصف الليل)`;
    if (hour24 === 12 && minute === 0) return `${base} (ظهراً)`;
  }

  return base;
}

/**
 * Formats a start and end time range strictly in 12-hour (ص / م) format.
 */
export function formatTimeRange12h(
  startTime: string,
  endTime: string,
  options?: { withMidnightNoonContext?: boolean }
): string {
  return `${formatTime12h(startTime, options)} - ${formatTime12h(endTime, options)}`;
}

/**
 * Builds a 12-hour string from hour12 (1..12), minute (0..59), and meridiem ('ص' | 'م').
 */
export function buildTime12h(hour12: number, minute: number, meridiem: Meridiem): string {
  const h = Math.min(12, Math.max(1, hour12));
  const m = Math.min(59, Math.max(0, minute)).toString().padStart(2, '0');
  return `${h}:${m}${meridiem}`;
}

/**
 * Internal helper ONLY for math/sorting/duration calculations. Never display this to users.
 */
export function toInternal24h(timeStr?: string | null): string {
  const { hour24, minute } = parseTimeComponents(timeStr);
  return `${hour24.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
}

/**
 * Returns minutes elapsed since shift start (defaults to 2:00م / 14:00).
 * Wraps cleanly across midnight.
 */
export function toShiftOffsetMinutes(timeStr: string, shiftStartTime: string = '2:00م'): number {
  const t = parseTimeComponents(timeStr);
  const s = parseTimeComponents(shiftStartTime);

  const tMins = t.hour24 * 60 + t.minute;
  const sMins = s.hour24 * 60 + s.minute;

  let diff = tMins - sMins;
  if (diff < 0) diff += 24 * 60;
  return diff;
}

/**
 * Computes exact duration in hours between startTime and endTime (handles midnight crossing).
 */
export function computePeriodDurationHours(startTime: string, endTime: string): number {
  const s = parseTimeComponents(startTime);
  const e = parseTimeComponents(endTime);
  const sMins = s.hour24 * 60 + s.minute;
  const eMins = e.hour24 * 60 + e.minute;
  let diff = eMins - sMins;
  if (diff <= 0) diff += 24 * 60;
  return parseFloat((diff / 60).toFixed(2));
}

/**
 * Checks if a period start time falls in late-night hours (10:00م - 6:00ص).
 */
export function isLateNightStartTime(startTime: string): boolean {
  const { hour24 } = parseTimeComponents(startTime);
  return hour24 >= 22 || hour24 < 6;
}

/**
 * Formats an ISO timestamp into Arabic date + 12-hour time (ص / م).
 */
export function formatDateTime12h(isoString: string): string {
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;
  const datePart = d.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const hour24 = d.getHours();
  const min = d.getMinutes().toString().padStart(2, '0');
  const meridiem: Meridiem = hour24 >= 12 ? 'م' : 'ص';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${datePart} • ${hour12}:${min}${meridiem}`;
}

/**
 * Adds deltaMinutes to a 12h/24h time string and returns strict 12-hour (ص / م) formatted time.
 */
export function addMinutesToTime12h(baseTimeStr: string, deltaMinutes: number): string {
  const { hour24, minute } = parseTimeComponents(baseTimeStr);
  const totalMins = ((hour24 * 60 + minute + deltaMinutes) % 1440 + 1440) % 1440;
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return formatTime12h(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
}

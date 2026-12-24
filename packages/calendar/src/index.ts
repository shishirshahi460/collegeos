import { BS_FIRST_YEAR, BS_MONTH_DAYS } from './data';

/** How a college wants dates shown. Dates are always STORED as AD "YYYY-MM-DD" strings. */
export type DateDisplay = 'AD' | 'BS' | 'BOTH';

export interface BsDate {
  year: number;
  month: number; // 1-12
  day: number; // 1-32
}

export const BS_MIN_YEAR = BS_FIRST_YEAR;
export const BS_MAX_YEAR = BS_FIRST_YEAR + BS_MONTH_DAYS.length - 1;

export const BS_MONTH_NAMES = [
  'Baisakh',
  'Jestha',
  'Ashadh',
  'Shrawan',
  'Bhadra',
  'Ashwin',
  'Kartik',
  'Mangsir',
  'Poush',
  'Magh',
  'Falgun',
  'Chaitra',
] as const;

const AD_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const DAY_MS = 86_400_000;

// All arithmetic is on whole UTC days, never on local time, so a timezone can never shift a date.
const EPOCH_DAY = Date.UTC(1943, 3, 14) / DAY_MS; // BS 2000-01-01

const YEAR_START: number[] = [];
let totalDays = 0;
for (const months of BS_MONTH_DAYS) {
  YEAR_START.push(totalDays);
  totalDays += months.reduce((sum, d) => sum + d, 0);
}

function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** First and last AD date this calendar can convert. */
export const AD_MIN = dayToIso(EPOCH_DAY);
export const AD_MAX = dayToIso(EPOCH_DAY + totalDays - 1);

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function isoToDay(iso: string): number | null {
  const m = ISO.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return ms / DAY_MS;
}

/** True for a real calendar date written as "YYYY-MM-DD" (rejects 2026-02-30). */
export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && isoToDay(value) !== null;
}

/** True if the AD date can be converted to BS. */
export function isInSupportedAdRange(iso: string): boolean {
  const day = isoToDay(iso);
  return day !== null && day >= EPOCH_DAY && day < EPOCH_DAY + totalDays;
}

export function isValidBsDate(year: number, month: number, day: number): boolean {
  if (![year, month, day].every(Number.isInteger)) return false;
  const months = BS_MONTH_DAYS[year - BS_FIRST_YEAR];
  if (!months || month < 1 || month > 12) return false;
  return day >= 1 && day <= months[month - 1];
}

export function daysInBsMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || year < BS_MIN_YEAR || year > BS_MAX_YEAR) {
    throw new RangeError(`BS year must be between ${BS_MIN_YEAR} and ${BS_MAX_YEAR}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError('BS month must be between 1 and 12');
  }
  return BS_MONTH_DAYS[year - BS_FIRST_YEAR][month - 1];
}

/** AD "YYYY-MM-DD" to BS. Throws RangeError for an invalid date or one outside AD_MIN..AD_MAX. */
export function adToBs(iso: string): BsDate {
  const day = isoToDay(iso);
  if (day === null) throw new RangeError(`Not a valid date: ${iso}`);
  const offset = day - EPOCH_DAY;
  if (offset < 0 || offset >= totalDays) {
    throw new RangeError(`AD date ${iso} is outside the supported range ${AD_MIN} to ${AD_MAX}`);
  }

  let low = 0;
  let high = YEAR_START.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (YEAR_START[mid] <= offset) low = mid;
    else high = mid - 1;
  }

  let rest = offset - YEAR_START[low];
  const months = BS_MONTH_DAYS[low];
  for (let m = 0; m < 12; m += 1) {
    if (rest < months[m]) return { year: BS_FIRST_YEAR + low, month: m + 1, day: rest + 1 };
    rest -= months[m];
  }
  throw new Error('Calendar table is inconsistent');
}

/** BS date to AD "YYYY-MM-DD". Throws RangeError if the BS date does not exist. */
export function bsToAd(year: number, month: number, day: number): string {
  if (!isValidBsDate(year, month, day)) {
    throw new RangeError(`Not a valid BS date: ${year}-${month}-${day} (supported ${BS_MIN_YEAR}-${BS_MAX_YEAR})`);
  }
  const months = BS_MONTH_DAYS[year - BS_FIRST_YEAR];
  let offset = YEAR_START[year - BS_FIRST_YEAR];
  for (let m = 0; m < month - 1; m += 1) offset += months[m];
  return dayToIso(EPOCH_DAY + offset + day - 1);
}

const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** "2083-04-26" style text for a BS date (display or typing only, never stored as the main date). */
export function bsToText(bs: BsDate): string {
  return `${pad(bs.year, 4)}-${pad(bs.month, 2)}-${pad(bs.day, 2)}`;
}

export function formatBs(bs: BsDate): string {
  return `${bs.day} ${BS_MONTH_NAMES[bs.month - 1]} ${bs.year}`;
}

export function formatAd(iso: string): string {
  const m = ISO.exec(iso);
  if (!m || isoToDay(iso) === null) return iso;
  return `${Number(m[3])} ${AD_MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}`;
}

/**
 * Text for a stored AD date, following the college setting. Falls back to AD when the date is outside
 * the BS range, and returns the input unchanged when it is not a real date.
 */
export function formatDate(iso: string, mode: DateDisplay): string {
  if (isoToDay(iso) === null) return iso;
  const ad = formatAd(iso);
  if (mode === 'AD' || !isInSupportedAdRange(iso)) return ad;
  const bs = formatBs(adToBs(iso));
  return mode === 'BS' ? `${bs} BS` : `${bs} BS (${ad})`;
}

/** Today's date (AD "YYYY-MM-DD") in a given IANA timezone, for example Asia/Kathmandu. */
export function todayInTimezone(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}
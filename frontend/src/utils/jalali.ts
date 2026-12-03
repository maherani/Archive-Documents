/**
 * Strict Jalali (Solar Hijri) <-> Canonical ISO/UTC calendar utilities (T060).
 *
 * Uses `jalaali-js` offline with strict leap-year checking (rejects Esfand 30 in non-leap
 * Jalali years such as 1402/12/30 while accepting leap years such as 1403/12/30) and rejects
 * inverted date ranges (`from > to`).
 */

import { isLeapJalaaliYear, isValidJalaaliDate, toGregorian, toJalaali } from "jalaali-js";

import { normalizeDigits, toPersianDigits } from "./persian";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const JALALI_DATE_RE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;

export interface ParsedJalaliDate {
  jy: number;
  jm: number;
  jd: number;
  formatted: string;
  iso: string;
}

export type JalaliRangeValidation =
  | { ok: true; fromFormatted?: string; toFormatted?: string; fromIso?: string; toIso?: string }
  | { ok: false; error: string };

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

export function isJalaliLeapYear(jy: number): boolean {
  return isLeapJalaaliYear(jy);
}

export function parseJalaliDate(raw: string): ParsedJalaliDate | null {
  const cleaned = normalizeDigits(raw).trim();
  const match = JALALI_DATE_RE.exec(cleaned);
  if (!match) {
    return null;
  }
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);

  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) {
    return null;
  }
  if (!isValidJalaaliDate(jy, jm, jd)) {
    return null;
  }
  // Extra explicit leap-year guard for Esfand 30
  if (jm === 12 && jd === 30 && !isLeapJalaaliYear(jy)) {
    return null;
  }

  const g = toGregorian(jy, jm, jd);
  return {
    jy,
    jm,
    jd,
    formatted: `${pad4(jy)}/${pad2(jm)}/${pad2(jd)}`,
    iso: `${pad4(g.gy)}-${pad2(g.gm)}-${pad2(g.gd)}`,
  };
}

export function formatJalaliDateFromIso(
  isoDate: string,
  options?: { persianDigits?: boolean },
): string {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (!match) {
    return isoDate;
  }
  const gy = Number(match[1]);
  const gm = Number(match[2]);
  const gd = Number(match[3]);
  const j = toJalaali(gy, gm, gd);
  const formatted = `${pad4(j.jy)}/${pad2(j.jm)}/${pad2(j.jd)}`;
  return options?.persianDigits ? toPersianDigits(formatted) : formatted;
}

export function formatJalaliDateTimeFromIso(
  isoDateTime: string,
  options?: { persianDigits?: boolean },
): string {
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) {
    return isoDateTime;
  }
  const j = toJalaali(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  const formatted =
    `${pad4(j.jy)}/${pad2(j.jm)}/${pad2(j.jd)} ` +
    `${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}`;
  return options?.persianDigits ? toPersianDigits(formatted) : formatted;
}

export function validateJalaliDateRange(
  fromRaw: string,
  toRaw: string,
): JalaliRangeValidation {
  const trimmedFrom = fromRaw.trim();
  const trimmedTo = toRaw.trim();

  let parsedFrom: ParsedJalaliDate | null = null;
  let parsedTo: ParsedJalaliDate | null = null;

  if (trimmedFrom) {
    parsedFrom = parseJalaliDate(trimmedFrom);
    if (!parsedFrom) {
      return {
        ok: false,
        error: "تاریخ شروع شمسی نامعتبر است (قالب صحیح: YYYY/MM/DD و رعایت سال کبیسه).",
      };
    }
  }

  if (trimmedTo) {
    parsedTo = parseJalaliDate(trimmedTo);
    if (!parsedTo) {
      return {
        ok: false,
        error: "تاریخ پایان شمسی نامعتبر است (قالب صحیح: YYYY/MM/DD و رعایت سال کبیسه).",
      };
    }
  }

  if (parsedFrom && parsedTo && parsedFrom.iso > parsedTo.iso) {
    return {
      ok: false,
      error: "بازه تاریخ نامعتبر است: تاریخ شروع نمی‌تواند بزرگ‌تر از تاریخ پایان باشد.",
    };
  }

  return {
    ok: true,
    fromFormatted: parsedFrom?.formatted,
    toFormatted: parsedTo?.formatted,
    fromIso: parsedFrom?.iso,
    toIso: parsedTo?.iso,
  };
}

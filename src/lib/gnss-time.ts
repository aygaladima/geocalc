// Module K maths: GNSS time scales. Pure functions, no DOM.
// Sources: IERS Bulletin C / IERS leap-second list (Leap_Second.dat, hpiers.obspm.fr/iers/bul/bulc/);
// GPS epoch 1980-01-06 00:00:00 UTC and TAI - GPS = 19 s exactly: IS-GPS-200 (Navstar GPS Space Segment / Navigation User Interfaces)
// and BIPM/IERS definition of TAI. Calendar <-> day count: H. Hinnant's public-domain "days_from_civil" algorithm (own implementation).
import { UserError } from "./angles";

export interface LeapEntry {
  /** effective date as days since 1970-01-01 */
  days: number;
  /** TAI - UTC in seconds from that date */
  taiMinusUtc: number;
}

export interface Calendar {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  /** seconds, 0 <= s < 61 (60.x only during a leap second) */
  s: number;
}

export function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civilFromDays(z0: number): { y: number; mo: number; d: number } {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: m <= 2 ? y + 1 : y, mo: m, d };
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

const e = (y: number, m: number, d: number, dt: number): LeapEntry => ({ days: daysFromCivil(y, m, d), taiMinusUtc: dt });

/** All steps of TAI - UTC since 1972-01-01 (IERS Leap_Second.dat). The last step is 2017-01-01 (37 s). */
export const LEAP_SECOND_TABLE: LeapEntry[] = [
  e(1972, 1, 1, 10), e(1972, 7, 1, 11), e(1973, 1, 1, 12), e(1974, 1, 1, 13), e(1975, 1, 1, 14), e(1976, 1, 1, 15),
  e(1977, 1, 1, 16), e(1978, 1, 1, 17), e(1979, 1, 1, 18), e(1980, 1, 1, 19), e(1981, 7, 1, 20), e(1982, 7, 1, 21),
  e(1983, 7, 1, 22), e(1985, 7, 1, 23), e(1988, 1, 1, 24), e(1990, 1, 1, 25), e(1991, 1, 1, 26), e(1992, 7, 1, 27),
  e(1993, 7, 1, 28), e(1994, 7, 1, 29), e(1996, 1, 1, 30), e(1997, 7, 1, 31), e(1999, 1, 1, 32), e(2006, 1, 1, 33),
  e(2009, 1, 1, 34), e(2012, 7, 1, 35), e(2015, 7, 1, 36), e(2017, 1, 1, 37),
];

export const GPS_EPOCH_DAYS = daysFromCivil(1980, 1, 6);
export const TAI_MINUS_GPS = 19;
export const SECONDS_PER_WEEK = 604800;

/** Text form of the table, for the user-editable textarea (date, TAI-UTC seconds). */
export function leapTableToText(table: LeapEntry[] = LEAP_SECOND_TABLE): string {
  return table
    .map((t) => {
      const c = civilFromDays(t.days);
      return `${c.y}-${String(c.mo).padStart(2, "0")}-${String(c.d).padStart(2, "0")}, ${t.taiMinusUtc}`;
    })
    .join("\n");
}

/** Parse "YYYY-MM-DD, TAI-UTC" lines. Lines starting with # and blank lines are skipped. */
export function parseLeapTable(text: string): LeapEntry[] {
  const out: LeapEntry[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const t = raw.trim();
    if (t === "" || t.startsWith("#")) return;
    const cells = t.split(/[,\t;]/).map((c) => c.trim());
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(cells[0] ?? "");
    if (!m) throw new UserError(`Leap-second table line ${i + 1}: the date "${cells[0]}" must look like 2017-01-01.`);
    const y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) throw new UserError(`Leap-second table line ${i + 1}: "${cells[0]}" is not a real calendar date.`);
    const dt = Number(cells[1]);
    if (cells[1] === undefined || cells[1] === "" || !Number.isFinite(dt)) throw new UserError(`Leap-second table line ${i + 1}: TAI-UTC "${cells[1] ?? ""}" is not a number.`);
    out.push({ days: daysFromCivil(y, mo, d), taiMinusUtc: dt });
  });
  if (out.length === 0) throw new UserError("The leap-second table is empty. Enter lines like 2017-01-01, 37.");
  out.sort((a, b) => a.days - b.days);
  for (let i = 1; i < out.length; i++) {
    if (out[i].days === out[i - 1].days) throw new UserError("The leap-second table has two lines with the same date.");
  }
  return out;
}

function firstDays(table: LeapEntry[]): number {
  return table[0].days;
}

/** TAI - UTC valid at the UTC calendar day `days` at 00:00:00 */
export function taiMinusUtcOnDay(days: number, table: LeapEntry[]): number {
  if (days < firstDays(table)) throw new UserError("UTC before the first leap-second table entry (1972-01-01) is not supported: UTC did not have whole-second steps before then.");
  let dt = table[0].taiMinusUtc;
  for (const t of table) if (t.days <= days) dt = t.taiMinusUtc;
  return dt;
}

export function validateCalendar(c: Calendar, what: string, allowLeap: boolean): void {
  if (!Number.isInteger(c.y) || c.mo < 1 || c.mo > 12 || !Number.isInteger(c.mo)) throw new UserError(`${what}: the month must be 1 to 12.`);
  if (!Number.isInteger(c.d) || c.d < 1 || c.d > daysInMonth(c.y, c.mo)) throw new UserError(`${what}: day ${c.d} does not exist in ${c.y}-${String(c.mo).padStart(2, "0")}.`);
  if (!Number.isInteger(c.h) || c.h < 0 || c.h > 23) throw new UserError(`${what}: the hour must be 0 to 23.`);
  if (!Number.isInteger(c.mi) || c.mi < 0 || c.mi > 59) throw new UserError(`${what}: the minute must be 0 to 59.`);
  if (c.s < 0 || c.s >= 61 || (c.s >= 60 && !allowLeap)) throw new UserError(`${what}: seconds must be from 0 up to (not including) 60.`);
}

/** Parse "YYYY-MM-DD HH:MM:SS.sss" (also "T" separator; time part optional). */
export function parseCalendar(text: string, what: string): Calendar {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d*)?))?\s*Z?\s*$/.exec(text);
  if (!m) throw new UserError(`${what} "${text.trim()}" must look like 2026-12-05 14:30:15.5 (year-month-day hour:minute:second).`);
  return { y: +m[1], mo: +m[2], d: +m[3], h: m[4] ? +m[4] : 0, mi: m[5] ? +m[5] : 0, s: m[6] ? +m[6] : 0 };
}

/** seconds since 1970-01-01 00:00:00 on the same (leap-free) scale as the calendar */
export function calendarToNominal(c: Calendar): number {
  return daysFromCivil(c.y, c.mo, c.d) * 86400 + c.h * 3600 + c.mi * 60 + c.s;
}

export function nominalToCalendar(sec: number): Calendar {
  const days = Math.floor(sec / 86400);
  const rem = sec - days * 86400;
  const { y, mo, d } = civilFromDays(days);
  const h = Math.floor(rem / 3600);
  const mi = Math.floor((rem - h * 3600) / 60);
  return { y, mo, d, h, mi, s: rem - h * 3600 - mi * 60 };
}

/** UTC calendar to TAI (seconds since 1970-01-01 00:00:00 on the TAI scale). Accepts 23:59:60 only on a real leap-second day. */
export function utcToTai(c: Calendar, table: LeapEntry[]): number {
  validateCalendar(c, "UTC time", true);
  const days = daysFromCivil(c.y, c.mo, c.d);
  if (c.s >= 60) {
    const after = taiMinusUtcOnDay(days + 1, table);
    const before = taiMinusUtcOnDay(days, table);
    if (c.h !== 23 || c.mi !== 59 || after - before !== 1) {
      throw new UserError(`UTC time: ${c.y}-${String(c.mo).padStart(2, "0")}-${String(c.d).padStart(2, "0")} ${c.h}:${String(c.mi).padStart(2, "0")}:60 is not a leap-second instant in the table (a leap second is 23:59:60 on the last day before a +1 s step).`);
    }
    return days * 86400 + 86399 + (c.s - 59) + before;
  }
  return calendarToNominal(c) + taiMinusUtcOnDay(days, table);
}

/** TAI back to UTC calendar. During a leap second the result has s = 60.x. */
export function taiToUtc(tai: number, table: LeapEntry[]): Calendar {
  const start = (t: LeapEntry) => t.days * 86400 + t.taiMinusUtc;
  if (tai < start(table[0])) throw new UserError("That instant is before 1972-01-01 UTC. Whole-second UTC is not defined before then.");
  let i = 0;
  for (let k = 0; k < table.length; k++) if (start(table[k]) <= tai) i = k;
  const next = table[i + 1];
  if (next && next.taiMinusUtc - table[i].taiMinusUtc === 1 && tai >= start(next) - 1) {
    // inside the leap second at the end of day next.days - 1
    const c = nominalToCalendar((next.days - 1) * 86400 + 86399);
    return { ...c, s: 60 + (tai - (start(next) - 1)) };
  }
  return nominalToCalendar(tai - table[i].taiMinusUtc);
}

export interface TimeForms {
  utc: Calendar;
  tai: Calendar;
  gps: Calendar;
  taiMinusUtc: number;
  gpsMinusUtc: number;
  jd: number;
  mjd: number;
  doy: number;
  gpsSeconds: number;
  gpsWeek: number;
  gpsWeekMod1024: number;
  gpsRollovers: number;
  tow: number;
  dayOfWeek: number;
}

export function allForms(tai: number, table: LeapEntry[]): TimeForms {
  const utc = taiToUtc(tai, table);
  const utcDays = daysFromCivil(utc.y, utc.mo, utc.d);
  const secOfDay = utc.h * 3600 + utc.mi * 60 + utc.s;
  const mjd = utcDays + 40587 + secOfDay / 86400;
  const gpsNominal = tai - TAI_MINUS_GPS;
  const gpsSeconds = gpsNominal - GPS_EPOCH_DAYS * 86400;
  const gpsWeek = Math.floor(gpsSeconds / SECONDS_PER_WEEK);
  const dt = taiMinusUtcOnDay(utcDays, table) + (utc.s >= 60 ? 1 : 0);
  return {
    utc,
    tai: nominalToCalendar(tai),
    gps: nominalToCalendar(gpsNominal),
    taiMinusUtc: dt,
    gpsMinusUtc: dt - TAI_MINUS_GPS,
    jd: mjd + 2400000.5,
    mjd,
    doy: utcDays - daysFromCivil(utc.y, 1, 1) + 1,
    gpsSeconds,
    gpsWeek,
    gpsWeekMod1024: ((gpsWeek % 1024) + 1024) % 1024,
    gpsRollovers: Math.floor(gpsWeek / 1024),
    tow: gpsSeconds - gpsWeek * SECONDS_PER_WEEK,
    dayOfWeek: Math.floor((gpsSeconds - gpsWeek * SECONDS_PER_WEEK) / 86400),
  };
}

export function taiFromGpsCalendar(c: Calendar): number {
  validateCalendar(c, "GPS time", false);
  return calendarToNominal(c) + TAI_MINUS_GPS;
}

export function taiFromTaiCalendar(c: Calendar): number {
  validateCalendar(c, "TAI time", false);
  return calendarToNominal(c);
}

export function taiFromGpsWeek(week: number, tow: number): number {
  if (!Number.isInteger(week) || week < 0) throw new UserError("GPS week must be a whole number, 0 or more.");
  if (tow < 0 || tow >= SECONDS_PER_WEEK) throw new UserError("Time of week must be from 0 up to (not including) 604800 seconds.");
  return GPS_EPOCH_DAYS * 86400 + week * SECONDS_PER_WEEK + tow + TAI_MINUS_GPS;
}

/** Julian Date (UTC) to TAI. The JD of UTC is taken as the leap-free day count. */
export function taiFromMjd(mjd: number, table: LeapEntry[]): number {
  const nominal = (mjd - 40587) * 86400;
  const days = Math.floor(nominal / 86400);
  return nominal + taiMinusUtcOnDay(days, table);
}

export function taiFromDoy(year: number, doy: number, secOfDay: number, table: LeapEntry[]): number {
  const n = isLeapYear(year) ? 366 : 365;
  if (!Number.isInteger(doy) || doy < 1 || doy > n) throw new UserError(`Day of year must be 1 to ${n} for ${year}.`);
  if (secOfDay < 0 || secOfDay >= 86400) throw new UserError("The time of day must be from 00:00:00 up to 23:59:59.");
  const days = daysFromCivil(year, 1, 1) + doy - 1;
  const nominal = days * 86400 + secOfDay;
  return nominal + taiMinusUtcOnDay(days, table);
}

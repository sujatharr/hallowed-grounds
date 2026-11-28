import SunCalc from 'suncalc';
import { suncalcAzimuthToCompass } from './azimuth.js';
import type { Location } from './location.js';
import { utcOffsetHours } from './utcOffset.js';

/** A calendar date at the Location. `month` is 0-based (0 = January), as in `Date.UTC`. */
export interface AnalysisDate {
  year: number;
  month: number;
  day: number;
}

export interface SunSample {
  /** Local clock minutes since midnight: 0, 30, ..., 1410. */
  minutesFromMidnight: number;
  altitudeDeg: number;
  /** Compass degrees clockwise from north, in [0, 360). */
  azimuthDeg: number;
  sunUp: boolean;
}

const SAMPLE_COUNT = 48;
const STEP_MINUTES = 30;

/** 48 sun samples at 30-minute steps over the local calendar day at the Location. Pure. */
export function sampleSunDay(location: Location, date: AnalysisDate): SunSample[] {
  const localMidnightMs =
    Date.UTC(date.year, date.month, date.day) - utcOffsetHours(location) * 3_600_000;
  const samples: SunSample[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const minutes = i * STEP_MINUTES;
    const time = new Date(localMidnightMs + minutes * 60_000);
    const pos = SunCalc.getPosition(time, location.lat, location.lon);
    const altitudeDeg = (pos.altitude * 180) / Math.PI;
    samples.push({
      minutesFromMidnight: minutes,
      altitudeDeg,
      azimuthDeg: suncalcAzimuthToCompass(pos.azimuth),
      sunUp: altitudeDeg > 0,
    });
  }
  return samples;
}

/** 21 December, 21 March and 21 June of the given year, in that order. */
export function defaultAnalysisDates(year: number): AnalysisDate[] {
  return [
    { year, month: 11, day: 21 },
    { year, month: 2, day: 21 },
    { year, month: 5, day: 21 },
  ];
}

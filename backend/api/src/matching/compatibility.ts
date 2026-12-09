import { haversineKm } from '@swolo/platform';
import {
  addDays,
  expandAvailability,
  isoWeekday,
  overlapMinutes,
  totalMinutes,
  weekdayName,
  type AvailabilityWindowInput,
  type UtcInterval,
} from './time.js';

export interface MatchActivity {
  readonly id: string;
  readonly name: string;
  readonly level: 0 | 1 | 2;
}

export interface MatchVenue {
  readonly id: string;
  readonly name: string;
}

export interface MatchPreferences {
  readonly intensity: string;
  readonly socialIntent: string;
  readonly partnerPreference: string;
  readonly groupSizePreference: string;
}

export interface MatchRoutine {
  readonly weekdays: readonly number[];
  readonly venues: readonly string[];
  readonly times: readonly string[];
  readonly activities: readonly string[];
}

export interface MatchProfile {
  readonly userId: string;
  readonly city: string | null;
  readonly location: { latitude: number; longitude: number } | null;
  readonly activities: readonly MatchActivity[];
  readonly preferences: MatchPreferences | null;
  readonly availability: readonly AvailabilityWindowInput[];
  readonly venues: readonly MatchVenue[];
  readonly clubs: readonly { id: string; name: string }[];
  readonly connectionIds: ReadonlySet<string>;
  readonly routine: MatchRoutine | null;
}

export interface CompatibilityResult {
  readonly score: number;
  readonly factors: Record<string, number>;
  readonly reasons: string[];
}

const LEVEL_NAMES = ['beginner', 'intermediate', 'advanced'] as const;

const INTENSITY_ORDER: Record<string, number> = {
  low: 0,
  moderate: 1,
  high: 2,
  any: 1,
};

function ratio(shared: number, smallest: number): number {
  return smallest === 0 ? 0 : Math.min(1, shared / smallest);
}

function intensityScore(a: string, b: string): number {
  if (a === 'any' || b === 'any') return 0.8;
  const difference = Math.abs((INTENSITY_ORDER[a] ?? 1) - (INTENSITY_ORDER[b] ?? 1));
  return difference === 0 ? 1 : difference === 1 ? 0.6 : 0.2;
}

function socialScore(a: string, b: string): number {
  if (a === b) return 1;
  if (a === 'both' || b === 'both') return 0.9;
  return 0.2;
}

function proximityScore(a: MatchProfile, b: MatchProfile): {
  factor: number;
  km: number;
} | null {
  if (!a.location || !b.location) return null;
  const km = haversineKm(
    a.location.latitude,
    a.location.longitude,
    b.location.latitude,
    b.location.longitude,
  );
  if (km <= 1) return { factor: 1, km };
  if (km <= 5) return { factor: 0.9, km };
  if (km <= 25) return { factor: 0.7, km };
  if (km <= 100) return { factor: 0.3, km };
  return { factor: 0.1, km };
}

/**
 * Scores one pair. Only the allow-listed dimensions above can contribute; there
 * is no attractiveness, inferred trait or protected attribute anywhere in the
 * input. Factors that cannot be computed for a pair are omitted and their weight
 * is renormalised, so missing data never reads as incompatibility.
 */
export function scorePair(
  viewer: MatchProfile,
  candidate: MatchProfile,
  weights: Readonly<Record<string, number>>,
  options: {
    readonly fromDate?: string;
    readonly days?: number;
    readonly atMs?: number | null;
    readonly routineEnabled?: boolean;
  } = {},
): CompatibilityResult {
  const factors: Record<string, number> = {};
  const reasons: { text: string; strength: number }[] = [];
  const fromDate = options.fromDate ?? new Date().toISOString().slice(0, 10);
  const days = options.days ?? 14;

  const viewerActivities = new Map(viewer.activities.map((activity) => [activity.id, activity]));
  const candidateActivities = new Map(
    candidate.activities.map((activity) => [activity.id, activity]),
  );
  const sharedActivities = [...viewerActivities.keys()].filter((id) =>
    candidateActivities.has(id),
  );
  const activityFactor = ratio(
    sharedActivities.length,
    Math.min(viewerActivities.size, candidateActivities.size),
  );
  factors.activity_overlap = activityFactor;
  if (sharedActivities.length === 1) {
    const name = viewerActivities.get(sharedActivities[0] ?? '')?.name;
    if (name) reasons.push({ text: `You both enjoy ${name}.`, strength: 0.9 + activityFactor });
  } else if (sharedActivities.length > 1) {
    reasons.push({
      text: `You have ${String(sharedActivities.length)} shared activity interests.`,
      strength: 0.8 + activityFactor,
    });
  }

  const viewerIntervals: UtcInterval[] = expandAvailability(viewer.availability, fromDate, days);
  const candidateIntervals: UtcInterval[] = expandAvailability(
    candidate.availability,
    fromDate,
    days,
  );
  let scheduleFactor: number | null = null;
  if (viewerIntervals.length > 0 && candidateIntervals.length > 0) {
    const overlap = overlapMinutes(viewerIntervals, candidateIntervals);
    const denominator = Math.min(
      totalMinutes(viewerIntervals),
      totalMinutes(candidateIntervals),
    );
    const coversRequestedTime =
      options.atMs === undefined || options.atMs === null
        ? null
        : candidateIntervals.some(
            (interval) => options.atMs! >= interval.startMs && options.atMs! < interval.endMs,
          );
    scheduleFactor =
      coversRequestedTime === false
        ? 0
        : denominator > 0
          ? Math.min(1, overlap / denominator)
          : 0;
    factors.schedule_overlap = scheduleFactor;
    if (scheduleFactor >= 0.3) {
      const overlapDay = bestOverlapDay(
        viewer.availability,
        candidate.availability,
        fromDate,
        days,
      );
      const sharedDays = overlappingDays(
        viewer.availability,
        candidate.availability,
        fromDate,
        days,
      );
      if (overlapDay !== null) {
        reasons.push({
          text:
            sharedDays.length > 2
              ? `You have overlapping availability on ${String(sharedDays.length)} days.`
              : `You have similar ${weekdayName(overlapDay)} availability.`,
          strength: 0.7 + scheduleFactor,
        });
      }
    }
  }

  const viewerVenueIds = new Set(viewer.venues.map((venue) => venue.id));
  const sharedVenues = candidate.venues.filter((venue) => viewerVenueIds.has(venue.id));
  if (viewer.venues.length > 0 && candidate.venues.length > 0) {
    const venueFactor = ratio(
      sharedVenues.length,
      Math.min(viewer.venues.length, candidate.venues.length),
    );
    factors.shared_venues = venueFactor;
    const venue = sharedVenues[0];
    if (venue && venueFactor >= 0.34) {
      reasons.push({
        text: `You both train at ${venue.name}.`,
        strength: 0.95 + venueFactor,
      });
    }
  }

  const proximity = proximityScore(viewer, candidate);
  if (proximity) {
    factors.proximity = proximity.factor;
    if (proximity.km <= 25) {
      reasons.push({ text: 'You are both based in the same area.', strength: 0.5 + proximity.factor });
    }
  }

  if (sharedActivities.length > 0) {
    let levelScore = 0;
    for (const id of sharedActivities) {
      const a = viewerActivities.get(id);
      const b = candidateActivities.get(id);
      if (!a || !b) continue;
      levelScore += 1 - Math.abs(a.level - b.level) / 2;
    }
    const experienceFactor = levelScore / sharedActivities.length;
    factors.experience = experienceFactor;
    if (experienceFactor >= 0.75) {
      const name = viewerActivities.get(sharedActivities[0] ?? '')?.name;
      reasons.push({
        text: name
          ? `You are at a similar ${LEVEL_NAMES[
              viewerActivities.get(sharedActivities[0] ?? '')?.level ?? 0
            ]} level in ${name}.`
          : 'You are at a similar experience level.',
        strength: 0.65 + experienceFactor,
      });
    }
  }

  if (viewer.preferences && candidate.preferences) {
    const intensity = intensityScore(
      viewer.preferences.intensity,
      candidate.preferences.intensity,
    );
    factors.intensity = intensity;
    if (intensity >= 0.6 && viewer.preferences.intensity !== 'any') {
      reasons.push({
        text: `You both prefer ${viewer.preferences.intensity} intensity sessions.`,
        strength: 0.55 + intensity,
      });
    }

    const social = socialScore(
      viewer.preferences.socialIntent,
      candidate.preferences.socialIntent,
    );
    factors.social = social;

    const mutualPartnerIntent =
      viewer.preferences.partnerPreference !== 'both' &&
      viewer.preferences.partnerPreference === candidate.preferences.partnerPreference;
    if (mutualPartnerIntent) {
      reasons.push({
        text: `You are both looking for ${viewer.preferences.partnerPreference} training partners.`,
        strength: 0.7,
      });
    }
  }

  const viewerConnections = viewer.connectionIds;
  const mutual = candidate.connectionIds
    ? [...candidate.connectionIds].filter((id) => viewerConnections.has(id)).length
    : 0;
  if (viewerConnections.size > 0) {
    factors.mutual_connections = Math.min(1, mutual / 3);
    if (mutual > 0) {
      reasons.push({
        text:
          mutual === 1
            ? 'You have 1 mutual connection.'
            : `You have ${String(mutual)} mutual connections.`,
        strength: 0.55 + Math.min(1, mutual / 3) * 0.3,
      });
    }
  }

  const viewerClubIds = new Set(viewer.clubs.map((club) => club.id));
  const sharedClubs = candidate.clubs.filter((club) => viewerClubIds.has(club.id));
  if (viewer.clubs.length > 0 && candidate.clubs.length > 0) {
    const clubFactor = ratio(sharedClubs.length, Math.min(viewer.clubs.length, candidate.clubs.length));
    factors.club_overlap = clubFactor;
    const club = sharedClubs[0];
    if (club) {
      reasons.push({
        text: `You are both members of ${club.name}.`,
        strength: 0.85 + clubFactor * 0.1,
      });
    }
  }

  if (options.routineEnabled !== false && viewer.routine && candidate.routine) {
    const sharedDays = viewer.routine.weekdays.filter((day) =>
      candidate.routine?.weekdays.includes(day),
    );
    const viewerRoutineVenues = new Set(viewer.routine.venues);
    const sharedRoutineVenues = candidate.routine.venues.filter((venue) =>
      viewerRoutineVenues.has(venue),
    );
    const viewerTimes = new Set(viewer.routine.times);
    const sharedTimes = candidate.routine.times.filter((time) => viewerTimes.has(time));
    const viewerRoutineActivities = new Set(viewer.routine.activities);
    const sharedRoutineActivities = candidate.routine.activities.filter((activity) =>
      viewerRoutineActivities.has(activity),
    );
    if (
      sharedDays.length > 0 ||
      sharedRoutineVenues.length > 0 ||
      sharedTimes.length > 0 ||
      sharedRoutineActivities.length > 0
    ) {
      const routineFactor = Math.min(
        1,
        (sharedDays.length > 0 ? 0.35 : 0) +
          (sharedRoutineVenues.length > 0 ? 0.3 : 0) +
          (sharedTimes.length > 0 ? 0.2 : 0) +
          (sharedRoutineActivities.length > 0 ? 0.15 : 0),
      );
      factors.routine = routineFactor;
      if (sharedDays[0]) {
        reasons.push({
          text: `You both tend to train on ${weekdayName(sharedDays[0])}s.`,
          strength: 0.45 + routineFactor * 0.2,
        });
      } else if (sharedRoutineVenues[0]) {
        reasons.push({
          text: `You both often train at ${sharedRoutineVenues[0]}.`,
          strength: 0.45 + routineFactor * 0.2,
        });
      } else if (sharedTimes[0]) {
        reasons.push({
          text: `You both tend to train in the ${sharedTimes[0]}.`,
          strength: 0.4 + routineFactor * 0.2,
        });
      } else if (sharedRoutineActivities[0]) {
        reasons.push({
          text: `You both often train ${sharedRoutineActivities[0]}.`,
          strength: 0.4 + routineFactor * 0.2,
        });
      }
    }
  }

  let weighted = 0;
  let applied = 0;
  for (const [key, value] of Object.entries(factors)) {
    const weight = weights[key];
    if (typeof weight === 'number' && weight > 0) {
      weighted += weight * Math.max(0, Math.min(1, value));
      applied += weight;
    }
  }
  const score = applied > 0 ? weighted / applied : 0;

  const uniqueReasons = reasons
    .sort((a, b) => b.strength - a.strength)
    .map((reason) => reason.text)
    .filter((text, index, all) => all.indexOf(text) === index)
    .slice(0, 4);

  if (uniqueReasons.length === 0) {
    uniqueReasons.push('You are both looking for training partners in the same community.');
  }

  const roundedFactors = Object.fromEntries(
    Object.entries(factors).map(([key, value]) => [key, Math.round(value * 10_000) / 10_000]),
  );

  return {
    score: Math.round(score * 10_000) / 10_000,
    factors: roundedFactors,
    reasons: uniqueReasons,
  };
}

function overlappingDays(
  a: readonly AvailabilityWindowInput[],
  b: readonly AvailabilityWindowInput[],
  fromDate: string,
  days: number,
): number[] {
  const result: number[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const date = addDays(fromDate, offset);
    const weekday = isoWeekday(date);
    const left = expandAvailability(
      a.filter((window) => window.weekday === weekday),
      date,
      1,
    );
    const right = expandAvailability(
      b.filter((window) => window.weekday === weekday),
      date,
      1,
    );
    if (overlapMinutes(left, right) >= 30) result.push(weekday);
  }
  return [...new Set(result)];
}

function bestOverlapDay(
  a: readonly AvailabilityWindowInput[],
  b: readonly AvailabilityWindowInput[],
  fromDate: string,
  days: number,
): number | null {
  return overlappingDays(a, b, fromDate, days)[0] ?? null;
}

/** Compatibility score for every pair in a set, used by group matching. */
export function pairwiseScores(
  profiles: readonly MatchProfile[],
  weights: Readonly<Record<string, number>>,
  options: { readonly routineEnabled?: boolean } = {},
): number[][] {
  return profiles.map((a) =>
    profiles.map((b) => (a.userId === b.userId ? 0 : scorePair(a, b, weights, options).score)),
  );
}

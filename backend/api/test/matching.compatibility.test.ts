import {
  scorePair,
  type MatchActivity,
  type MatchProfile,
  type MatchVenue,
} from '../src/matching/compatibility.js';

const weights = {
  activity_overlap: 2,
  schedule_overlap: 2,
  shared_venues: 1.5,
  proximity: 1,
  experience: 0.8,
  intensity: 0.5,
  social: 0.4,
  mutual_connections: 0.3,
  club_overlap: 0.8,
  routine: 0.5,
};

const activity: MatchActivity = { id: 'activity-1', name: 'Muay Thai', level: 1 };
const venue: MatchVenue = { id: 'venue-1', name: 'Northside Gym' };
const mondayEvening = {
  weekday: 1,
  start: '18:00',
  end: '20:00',
  timezone: 'Europe/London',
};

function profile(overrides: Partial<MatchProfile> = {}): MatchProfile {
  return {
    userId: 'candidate',
    city: 'London',
    location: { latitude: 51.51, longitude: -0.12 },
    activities: [activity],
    preferences: {
      intensity: 'high',
      socialIntent: 'both',
      partnerPreference: 'regular',
      groupSizePreference: 'one_to_one',
    },
    availability: [mondayEvening],
    venues: [venue],
    clubs: [],
    connectionIds: new Set<string>(),
    routine: null,
    ...overrides,
  };
}

describe('explainable compatibility scoring', () => {
  it('uses shared records and explains the strongest reasons', () => {
    const viewer = profile({ userId: 'viewer' });
    const result = scorePair(viewer, profile(), weights, {
      fromDate: '2026-07-06',
      days: 7,
    });

    expect(result.score).toBeGreaterThan(0.8);
    expect(result.factors.activity_overlap).toBe(1);
    expect(result.factors.schedule_overlap).toBe(1);
    expect(result.factors.shared_venues).toBe(1);
    expect(result.reasons).toContain('You both train at Northside Gym.');
    expect(result.reasons).toContain('You both enjoy Muay Thai.');
    expect(result.reasons.join(' ')).toMatch(/availability|shared activity/);
  });

  it('renormalises weights when a dimension has no data instead of scoring it as zero', () => {
    const viewer = profile({ userId: 'viewer', preferences: null });
    const candidate = profile({ preferences: null, availability: [] });
    const result = scorePair(viewer, candidate, weights, { fromDate: '2026-07-06' });

    expect(result.factors).not.toHaveProperty('schedule_overlap');
    expect(result.score).toBeGreaterThan(0);
  });

  it('does not treat blocked or unavailable members as compatible by itself', () => {
    // Blocking is enforced by candidate selection queries, not by a scoring
    // bonus. This test documents that the scorer has no such input at all.
    const result = scorePair(profile({ userId: 'viewer' }), profile(), weights);
    expect(Object.keys(result.factors)).not.toContain('blocked');
    expect(Object.keys(result.factors)).not.toContain('attractiveness');
  });

  it('omits routine signals when routine matching is disabled', () => {
    const withRoutine = profile({
      userId: 'viewer',
      activities: [],
      preferences: null,
      availability: [],
      venues: [],
      location: null,
      routine: {
        weekdays: [1],
        venues: ['Northside Gym'],
        times: ['evening'],
        activities: ['Running'],
      },
    });
    const candidate = profile({
      activities: [],
      preferences: null,
      availability: [],
      venues: [],
      location: null,
      routine: {
        weekdays: [1],
        venues: ['Northside Gym'],
        times: ['evening'],
        activities: ['Running'],
      },
    });

    const enabled = scorePair(withRoutine, candidate, weights, {
      fromDate: '2026-07-06',
      routineEnabled: true,
    });
    const disabled = scorePair(withRoutine, candidate, weights, {
      fromDate: '2026-07-06',
      routineEnabled: false,
    });

    expect(enabled.factors.routine).toBe(1);
    expect(enabled.reasons.join(' ')).toMatch(/tend to train/);
    expect(disabled.factors).not.toHaveProperty('routine');
  });

  it('rewards compatible experience and intensity but never exact identity alone', () => {
    const viewer = profile({ userId: 'viewer' });
    const near = profile({
      activities: [{ ...activity, level: 2 }],
      preferences: {
        intensity: 'moderate',
        socialIntent: 'both',
        partnerPreference: 'occasional',
        groupSizePreference: 'small_group',
      },
      availability: [],
      venues: [],
      location: null,
    });
    const result = scorePair(viewer, near, weights, { fromDate: '2026-07-06' });
    expect(result.factors.experience).toBe(0.5);
    expect(result.factors.intensity).toBe(0.6);
    expect(result.score).toBeGreaterThan(0);
  });

  it('keeps every score bounded and deterministic', () => {
    const first = scorePair(profile({ userId: 'viewer' }), profile(), weights);
    const second = scorePair(profile({ userId: 'viewer' }), profile(), weights);
    expect(first).toEqual(second);
    expect(first.score).toBeGreaterThanOrEqual(0);
    expect(first.score).toBeLessThanOrEqual(1);
    expect(first.reasons.length).toBeLessThanOrEqual(4);
  });
});

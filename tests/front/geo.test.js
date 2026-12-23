import { describe, it, expect } from 'vitest';
import { distanceKm, distanceTo, mainArea } from '../../public/js/geo.js';
import { formatDistance, formatMonth, formatNote, today } from '../../public/js/format.js';

describe('distances', () => {
  it('distance nulle au même point, 1 degré de latitude ≈ 111 km', () => {
    expect(distanceKm(48.85, 2.34, 48.85, 2.34)).toBe(0);
    expect(distanceKm(48, 2, 49, 2)).toBeCloseTo(111.2, 0);
  });

  it('null sans position ou sans coordonnées', () => {
    expect(distanceTo(null, { coordinates: { lat: 1, lng: 1 } })).toBeNull();
    expect(distanceTo({ lat: 1, lng: 1 }, { coordinates: null })).toBeNull();
  });
});

describe('mainArea', () => {
  const paris = [{ lat: 48.86, lng: 2.35 }, { lat: 48.87, lng: 2.36 }, { lat: 48.85, lng: 2.37 }];
  const marseille = { lat: 43.3, lng: 5.37 };

  it('laisse de côté une adresse isolée', () => {
    expect(mainArea([...paris, marseille])).toEqual(paris);
  });

  it('garde tout quand les adresses sont dispersées', () => {
    const spread = [paris[0], marseille, { lat: 45.76, lng: 4.83 }];
    expect(mainArea(spread)).toEqual(spread);
  });
});

describe('mise en forme', () => {
  it('distances, notes et mois à la française', () => {
    expect(formatDistance(0.35)).toBe('350 m');
    expect(formatDistance(2.44)).toBe('2,4 km');
    expect(formatNote(4.43)).toBe('4,4');
    expect(formatMonth('2025-07-01T00:00:00.000Z')).toBe('juillet 2025');
    expect(formatMonth(null)).toBeNull();
  });

  it('today suit le jour local, pas UTC', () => {
    expect(today(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
  });
});

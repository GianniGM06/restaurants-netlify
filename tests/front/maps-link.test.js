import { describe, it, expect } from 'vitest';
import { findMapsLink, isShortLink, parseMapsLink, placeKey } from '../../public/js/maps-link.js';

const LONG = 'https://www.google.com/maps/place/G%C3%A9osmine/@48.8656635,2.3703891,17z/data=!3m1!4b1!4m6!3m5!1s0x47e66d00a47c86d1:0xe5f28f6203c1c5ba!8m2!3d48.8656635!4d2.3703891!16s%2Fg%2F11sjgvmg_m!18m1!1e1?entry=tts&skid=x';

describe('lien Google Maps', () => {
  it('reconnaît un lien, même au milieu d\'un texte partagé', () => {
    expect(findMapsLink('Mazali https://maps.app.goo.gl/kKGzGDsbVrE2vjZH9?g_st=ic')).toBe('https://maps.app.goo.gl/kKGzGDsbVrE2vjZH9?g_st=ic');
    expect(findMapsLink(LONG)).toBe(LONG);
    for (const other of ['', null, 'Mazali', 'https://www.google.com/search?q=mazali', 'https://google.com.pirate.fr/maps/place/X', 'https://maps.app.goo.gl/']) {
      expect(findMapsLink(other)).toBeNull();
    }
  });

  it('distingue les liens courts', () => {
    expect(isShortLink('https://maps.app.goo.gl/kKGzGDsbVrE2vjZH9')).toBe(true);
    expect(isShortLink('https://goo.gl/maps/abcdef')).toBe(true);
    expect(isShortLink('https://goo.gl/abcdef')).toBe(false);
    expect(isShortLink('http://maps.app.goo.gl/kKGzGDsbVrE2vjZH9')).toBe(false);
    expect(isShortLink(LONG)).toBe(false);
    expect(isShortLink('pas un lien')).toBe(false);
  });

  it('lit le nom et la position, et enlève le suivi', () => {
    expect(parseMapsLink(LONG)).toEqual({
      name: 'Géosmine',
      address: '',
      coordinates: { lat: 48.8656635, lng: 2.3703891 },
      url: 'https://www.google.com/maps/place/G%C3%A9osmine/data=!4m2!3m1!1s0x47e66d00a47c86d1:0xe5f28f6203c1c5ba',
    });
  });

  it('lit la forme des téléphones, nom et adresse dans la recherche', () => {
    const found = parseMapsLink('https://maps.google.com/?q=Chez+Paul,+bar+%C3%A0+vin,+13+Rue+de+Charonne,+75011+Paris,+France&ftid=0x47e6:0xAB');
    expect(found).toMatchObject({ name: 'Chez Paul, bar à vin', address: '13 Rue de Charonne, 75011 Paris', coordinates: null });
    expect(placeKey(found.url)).toBe('0x47e6:0xab');
  });

  it('rend à l\'adresse une rue sans numéro', () => {
    expect(parseMapsLink('https://maps.google.com/?q=Chez+D,+Place+du+March%C3%A9,+75001+Paris,+France')).toMatchObject({ name: 'Chez D', address: 'Place du Marché, 75001 Paris' });
  });

  it('lien qui garde la trace d\'un autre lieu : prend le dernier', () => {
    const found = parseMapsLink('https://www.google.com/maps/place/Chez+B/@48.8,2.3,17z/data=!4m14!1m7!3m6!1s0xa1:0xa2!2sChez+A!8m2!3d48.1!4d2.1!3m5!1s0xb1:0xb2!8m2!3d48.2!4d2.2');
    expect(found.coordinates).toEqual({ lat: 48.2, lng: 2.2 });
    expect(placeKey(found.url)).toBe('0xb1:0xb2');
  });

  it('ne prend pas un point de la carte ou un lien abîmé pour un resto', () => {
    expect(parseMapsLink('https://maps.google.com/?q=48.85,2.35')).toBeNull();
    expect(parseMapsLink('https://www.google.com/maps/place/48%C2%B051\'24.0%22N/@48.85,2.35,17z')).toBeNull();
    expect(parseMapsLink('https://www.google.com/maps/place/G%C3/@48.85,2.35,17z')).toBeNull();
    expect(parseMapsLink('https://www.google.com/maps/@48.85,2.35,17z')).toBeNull();
  });
});

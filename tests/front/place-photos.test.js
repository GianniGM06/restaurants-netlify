import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LOADING, PlacePhotos } from '../../public/js/place-photos.js';

const r = { id: '7', photos: [] };
const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });

let onLoad;
let photos;
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => answer(200, { url: 'https://a.fr/1.jpg', credit: null })));
  onLoad = vi.fn();
  photos = new PlacePhotos(onLoad);
  photos.enabled = true;
});
const settled = () => vi.waitFor(() => expect(onLoad).toHaveBeenCalled());

describe('photos Google', () => {
  it('rien n\'est demandé sans clé côté serveur', () => {
    photos.enabled = false;
    photos.load('7');
    expect(fetch).not.toHaveBeenCalled();
    expect(photos.cover(r)).toBeNull();
  });

  it('une seule requête par adresse et par visite', async () => {
    expect(photos.cover(r)).toBe(LOADING);
    photos.load('7');
    photos.load('7');
    await settled();
    photos.load('7');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(photos.cover(r)).toMatchObject({ url: 'https://a.fr/1.jpg', google: true });
  });

  it('adresse sans photo : retenu, sans arrêter les autres', async () => {
    fetch.mockResolvedValue(answer(404, { message: 'non' }));
    photos.load('7');
    await settled();
    expect(onLoad).toHaveBeenCalledWith('7');
    expect(photos.cover(r)).toBeNull();
    expect(photos.enabled).toBe(true);
  });

  it('quota atteint : tout le carnet repasse sans photo, une seule fois', async () => {
    fetch.mockResolvedValue(answer(429, { message: 'quota' }));
    photos.load('7');
    photos.load('8');
    await settled();
    await new Promise((resolve) => setTimeout(resolve));
    expect(onLoad.mock.calls).toEqual([[null]]);
    expect(photos.cover(r)).toBeNull();
  });
});

import { buildBeach } from './beach';
import { buildGarden } from './garden';
import { buildNight } from './night';
import type { Place } from './place';
import { buildPlayroom } from './scenery';
import type { KartTrackId } from './track';

/** Builds the scenery of circuit `id` (the one in use: its road is read from track.ts), and only that. */
export function buildPlace(id: KartTrackId, anisotropy: number, top: boolean, motion: number): Place {
  switch (id) {
    case 'garden': return buildGarden(anisotropy, top, motion);
    case 'beach': return buildBeach(anisotropy, top, motion);
    case 'night': return buildNight(anisotropy, top, motion);
    case 'room': return buildPlayroom(anisotropy, top, motion);
  }
}

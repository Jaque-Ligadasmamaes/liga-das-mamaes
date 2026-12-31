// Na Liga não há personagens reais: a tela de resultado fica só com as estrelas e o confete.
import type { FamilyId } from './characters';
export type Framing = 'head' | 'bust';
export const headPicture = (_id: FamilyId, _framing: Framing = 'head'): Promise<string | null> => Promise.resolve(null);
export interface FamilyStage { play(energy: number, motion: number): void; dispose(): void }
export const familyStage = (_holder: HTMLElement): FamilyStage => ({ play() {}, dispose() {} });

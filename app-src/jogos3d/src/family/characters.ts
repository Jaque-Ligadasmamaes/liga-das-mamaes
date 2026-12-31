import type * as THREE from 'three';
import type { DriverId } from '../kart/look';
export type FamilyId = DriverId;
export const copyCharacter = (_url: string): Promise<THREE.Object3D> => Promise.reject(new Error('sem modelo'));

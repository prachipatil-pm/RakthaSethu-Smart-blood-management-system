import type { BloodGroup, BloodInventoryMap } from '../types/raktasetu.ts';

export const ALL_BLOOD_GROUPS: BloodGroup[] = [
  'O-',
  'O+',
  'A-',
  'A+',
  'B-',
  'B+',
  'AB-',
  'AB+',
];

export const BLOOD_COMPATIBILITY_DISCLAIMER =
  'Compatibility is only an initial red-cell matching guide. Actual transfusion requires hospital verification, blood grouping, crossmatching and clinical approval.';

export const AVAILABILITY_NOT_CONFIRMED_TEXT =
  'Availability not confirmed. Contact hospital.';

/**
 * Red Blood Cell (RBC) recipient compatibility matrix.
 * Key = recipient required blood group; Value = compatible donor blood groups (most exact first).
 * All final transfusions require laboratory cross-matching by a qualified medical professional.
 */
export const RBC_COMPATIBLE_DONORS: Record<BloodGroup, BloodGroup[]> = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
};

export function getCompatibleDonorGroups(recipientGroup: BloodGroup): BloodGroup[] {
  return RBC_COMPATIBLE_DONORS[recipientGroup] ?? [recipientGroup];
}

export function isCompatibleDonor(donorGroup: BloodGroup, recipientGroup: BloodGroup): boolean {
  return getCompatibleDonorGroups(recipientGroup).includes(donorGroup);
}

export function getAvailableGroupsFromInventory(inventory?: BloodInventoryMap): BloodGroup[] {
  if (!inventory) return [];
  return ALL_BLOOD_GROUPS.filter((bg) => {
    const count = inventory[bg];
    return typeof count === 'number' && Number.isFinite(count) && count > 0;
  });
}

export interface BloodInventoryEntry {
  bloodGroup: BloodGroup;
  units: number;
  isExact?: boolean;
}

export function getInventoryEntries(inventory?: BloodInventoryMap): BloodInventoryEntry[] {
  if (!inventory) return [];
  return ALL_BLOOD_GROUPS.reduce<BloodInventoryEntry[]>((acc, bg) => {
    const count = inventory[bg];
    if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
      acc.push({ bloodGroup: bg, units: Math.floor(count) });
    }
    return acc;
  }, []);
}

export function getCompatibleInventoryMatches(
  inventory: BloodInventoryMap | undefined,
  recipientGroup: BloodGroup
): BloodInventoryEntry[] {
  if (!inventory) return [];
  const compatible = getCompatibleDonorGroups(recipientGroup);
  return compatible.reduce<BloodInventoryEntry[]>((acc, bg) => {
    const count = inventory[bg];
    if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
      acc.push({
        bloodGroup: bg,
        units: Math.floor(count),
        isExact: bg === recipientGroup,
      });
    }
    return acc;
  }, []);
}

export function getTotalUnits(entries: BloodInventoryEntry[]): number {
  return entries.reduce((sum, item) => sum + item.units, 0);
}

export function formatInventoryTimestamp(ts: unknown): string | null {
  if (!ts) return null;
  let date: Date | null = null;
  if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null) {
    const maybe = ts as { toDate?: () => Date; seconds?: number };
    if (typeof maybe.toDate === 'function') {
      date = maybe.toDate();
    } else if (typeof maybe.seconds === 'number') {
      date = new Date(maybe.seconds * 1000);
    }
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }

  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

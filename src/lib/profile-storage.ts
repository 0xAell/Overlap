import {
  ecosystemIds,
  interestIds,
  offeringIds,
  roleIds,
  seekingIds,
} from "@/lib/taxonomy";
import type { DiscoveryProfile } from "@/lib/types";

export const profileStorageKey = "overlap.onboarding-profile.v1";

export const defaultDiscoveryProfile: DiscoveryProfile = {
  roles: [],
  ecosystems: ["eth_mainnet"],
  interests: [],
  seeking: [],
  offering: [],
  about: "",
  building: "",
};

export interface ProfileHydrationEnv {
  storage: Pick<Storage, "getItem" | "setItem">;
  scheduleFrame: (callback: () => void) => number;
  cancelFrame: (id: number) => void;
}

function sanitizeSelections<T extends string>(
  value: unknown,
  allowed: readonly T[],
  max: number,
): T[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const allowedSet = new Set(allowed);
  const unique: T[] = [];

  for (const item of value) {
    if (
      typeof item === "string" &&
      allowedSet.has(item as T) &&
      !unique.includes(item as T)
    ) {
      unique.push(item as T);
      if (unique.length >= max) {
        break;
      }
    }
  }

  return unique;
}

function sanitizeText(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 160) : "";
}

export function parseStoredDiscoveryProfile(
  raw: string | null,
): DiscoveryProfile | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const record = parsed as Record<string, unknown>;

    return {
      ...defaultDiscoveryProfile,
      roles: sanitizeSelections(
        record.roles ?? defaultDiscoveryProfile.roles,
        roleIds,
        4,
      ),
      ecosystems: sanitizeSelections(
        record.ecosystems ?? defaultDiscoveryProfile.ecosystems,
        ecosystemIds,
        5,
      ),
      interests: sanitizeSelections(
        record.interests ?? defaultDiscoveryProfile.interests,
        interestIds,
        6,
      ),
      seeking: sanitizeSelections(
        record.seeking ?? defaultDiscoveryProfile.seeking,
        seekingIds,
        6,
      ),
      offering: sanitizeSelections(
        record.offering ?? defaultDiscoveryProfile.offering,
        offeringIds,
        6,
      ),
      about: sanitizeText(record.about),
      building: sanitizeText(record.building),
    };
  } catch {
    return null;
  }
}

export function readStoredDiscoveryProfile(
  storage: Pick<Storage, "getItem">,
): DiscoveryProfile | null {
  try {
    return parseStoredDiscoveryProfile(storage.getItem(profileStorageKey));
  } catch {
    return null;
  }
}

export function writeStoredDiscoveryProfile(
  storage: Pick<Storage, "setItem">,
  profile: DiscoveryProfile,
): boolean {
  try {
    storage.setItem(profileStorageKey, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

export function startProfileStorageHydration({
  env,
  gate,
  onHydrate,
}: {
  env: ProfileHydrationEnv;
  gate: { hydrated: boolean };
  onHydrate: (profile: DiscoveryProfile) => void;
}) {
  const restored = readStoredDiscoveryProfile(env.storage);
  const frameId = env.scheduleFrame(() => {
    if (gate.hydrated) {
      return;
    }

    gate.hydrated = true;

    if (restored) {
      onHydrate(restored);
      return;
    }

    writeStoredDiscoveryProfile(env.storage, defaultDiscoveryProfile);
  });

  return () => {
    env.cancelFrame(frameId);
  };
}

export function persistProfileIfHydrated({
  gate,
  profile,
  storage,
}: {
  gate: { hydrated: boolean };
  profile: DiscoveryProfile;
  storage: Pick<Storage, "setItem">;
}) {
  if (!gate.hydrated) {
    return false;
  }

  return writeStoredDiscoveryProfile(storage, profile);
}

import { describe, expect, it } from "vitest";

import {
  defaultDiscoveryProfile,
  parseStoredDiscoveryProfile,
  persistProfileIfHydrated,
  profileStorageKey,
  readStoredDiscoveryProfile,
  startProfileStorageHydration,
} from "../src/lib/profile-storage";
import type { DiscoveryProfile } from "../src/lib/types";

function createMemoryEnv(initialValue?: string) {
  const map = new Map<string, string>();
  if (initialValue !== undefined) {
    map.set(profileStorageKey, initialValue);
  }

  let nextId = 1;
  const frames = new Map<number, () => void>();

  return {
    map,
    storage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    },
    scheduleFrame: (callback: () => void) => {
      const id = nextId++;
      frames.set(id, callback);
      return id;
    },
    cancelFrame: (id: number) => {
      frames.delete(id);
    },
    flushFrames: () => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, callback] of pending) {
        callback();
      }
    },
  };
}

describe("profile storage helpers", () => {
  it("rejects non-object JSON payloads such as null, arrays, and primitives without throwing", () => {
    expect(parseStoredDiscoveryProfile(null)).toBeNull();
    expect(parseStoredDiscoveryProfile("")).toBeNull();
    expect(parseStoredDiscoveryProfile("null")).toBeNull();
    expect(parseStoredDiscoveryProfile("42")).toBeNull();
    expect(parseStoredDiscoveryProfile("true")).toBeNull();
    expect(parseStoredDiscoveryProfile("[]")).toBeNull();
    expect(parseStoredDiscoveryProfile("{broken")).toBeNull();
  });

  it("deduplicates selections, filters unknown tags, and trims text fields", () => {
    const parsed = parseStoredDiscoveryProfile(
      JSON.stringify({
        roles: ["builder", "builder", "invalid", "creator", "trader", "artist"],
        ecosystems: ["base", "base", "solana"],
        interests: ["ai", "ai", "unknown"],
        seeking: ["feedback", "feedback"],
        offering: ["build", "build"],
        about: `  ${"a".repeat(200)}  `,
        building: "  Overlap mini app  ",
      }),
    );

    expect(parsed).toEqual({
      roles: ["builder", "creator", "trader", "artist"],
      ecosystems: ["base", "solana"],
      interests: ["ai"],
      seeking: ["feedback"],
      offering: ["build"],
      about: "a".repeat(160),
      building: "Overlap mini app",
    });
  });

  it("preserves a saved profile across StrictMode mount-cancel-remount cycles", () => {
    const savedProfile: DiscoveryProfile = {
      roles: ["builder", "creator"],
      ecosystems: ["base"],
      interests: ["ai"],
      seeking: ["feedback"],
      offering: ["build"],
      about: "Saved bio",
      building: "Saved project",
    };
    const env = createMemoryEnv(JSON.stringify(savedProfile));
    const gate = { hydrated: false };
    let activeProfile = defaultDiscoveryProfile;

    // First mount: schedules rAF hydration and runs the [profile] persistence effect.
    const cleanupFirstMount = startProfileStorageHydration({
      env,
      gate,
      onHydrate: (next) => {
        activeProfile = next;
      },
    });
    persistProfileIfHydrated({
      gate,
      profile: activeProfile,
      storage: env.storage,
    });

    // StrictMode immediately cleans up before rAF fires and re-runs effects.
    cleanupFirstMount();
    expect(JSON.parse(env.map.get(profileStorageKey)!)).toEqual(savedProfile);

    startProfileStorageHydration({
      env,
      gate,
      onHydrate: (next) => {
        activeProfile = next;
      },
    });
    persistProfileIfHydrated({
      gate,
      profile: activeProfile,
      storage: env.storage,
    });

    // Animation frame fires on the second mount and restores the saved profile.
    env.flushFrames();
    persistProfileIfHydrated({
      gate,
      profile: activeProfile,
      storage: env.storage,
    });

    expect(activeProfile).toEqual(savedProfile);
    expect(JSON.parse(env.map.get(profileStorageKey)!)).toEqual(savedProfile);
  });

  it("does not overwrite a user edit made before the initial animation frame fires", () => {
    const staleStored: DiscoveryProfile = {
      ...defaultDiscoveryProfile,
      roles: ["trader"],
      ecosystems: ["solana"],
    };
    const env = createMemoryEnv(JSON.stringify(staleStored));
    const gate = { hydrated: false };
    let activeProfile = defaultDiscoveryProfile;

    startProfileStorageHydration({
      env,
      gate,
      onHydrate: (next) => {
        activeProfile = next;
      },
    });

    // User selects a role before rAF fires.
    gate.hydrated = true;
    activeProfile = {
      ...defaultDiscoveryProfile,
      roles: ["builder"],
      ecosystems: ["base"],
    };
    persistProfileIfHydrated({
      gate,
      profile: activeProfile,
      storage: env.storage,
    });

    env.flushFrames();

    expect(activeProfile.roles).toEqual(["builder"]);
    expect(JSON.parse(env.map.get(profileStorageKey)!).roles).toEqual(["builder"]);
  });

  it("handles restricted storage environments that throw on access", () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };

    expect(readStoredDiscoveryProfile(throwingStorage)).toBeNull();
    expect(
      persistProfileIfHydrated({
        gate: { hydrated: true },
        profile: defaultDiscoveryProfile,
        storage: throwingStorage,
      }),
    ).toBe(false);
  });
});

import { sdk as realMiniAppSdk } from "@farcaster/miniapp-sdk";
import { describe, expect, it, vi } from "vitest";

import {
  composeCandidateIntro,
  openCandidateProfile,
  type MiniAppActionsClient,
} from "../src/lib/miniapp-actions";

describe("Mini App card actions", () => {
  it("falls back to clipboard immediately outside a Mini App host instead of hanging on Comlink", async () => {
    const copied: string[] = [];

    const outcome = await composeCandidateIntro({
      text: "Strong Overlap match: Lina Park (@linapark)",
      loadSdk: async () => realMiniAppSdk,
      copyText: async (value) => {
        copied.push(value);
      },
    });

    expect(outcome).toBe("clipboard");
    expect(copied).toEqual(["Strong Overlap match: Lina Park (@linapark)"]);
  });

  it("opens the public Warpcast profile URL outside a Mini App host even when fid is present", async () => {
    const opened: string[] = [];

    const outcome = await openCandidateProfile({
      fid: 42,
      username: "linapark",
      loadSdk: async () => realMiniAppSdk,
      openUrl: (url) => {
        opened.push(url);
      },
    });

    expect(outcome).toBe("web");
    expect(opened).toEqual(["https://warpcast.com/linapark"]);
  });

  it("skips loading the SDK altogether when the caller already knows inMiniApp is false", async () => {
    const loadSdk = vi.fn<() => Promise<MiniAppActionsClient>>();
    const opened: string[] = [];

    const outcome = await openCandidateProfile({
      fid: 42,
      username: "@linapark",
      inMiniApp: false,
      loadSdk,
      openUrl: (url) => {
        opened.push(url);
      },
    });

    expect(outcome).toBe("web");
    expect(loadSdk).not.toHaveBeenCalled();
    expect(opened).toEqual(["https://warpcast.com/linapark"]);
  });

  it("uses native Mini App actions when hosted inside Farcaster", async () => {
    const composeCast = vi.fn(async () => ({ cast: null }));
    const viewProfile = vi.fn(async () => undefined);
    const hostedSdk: MiniAppActionsClient = {
      isInMiniApp: async () => true,
      actions: {
        composeCast,
        viewProfile,
      },
    };

    const composeOutcome = await composeCandidateIntro({
      text: "Intro cast",
      inMiniApp: true,
      loadSdk: async () => hostedSdk,
      copyText: () => {
        throw new Error("should not copy when native compose succeeds");
      },
    });

    const profileOutcome = await openCandidateProfile({
      fid: 99,
      username: "deonreed",
      inMiniApp: true,
      loadSdk: async () => hostedSdk,
      openUrl: () => {
        throw new Error("should not open web URL when native viewProfile succeeds");
      },
    });

    expect(composeOutcome).toBe("miniapp");
    expect(composeCast).toHaveBeenCalledWith({ text: "Intro cast" });
    expect(profileOutcome).toBe("miniapp");
    expect(viewProfile).toHaveBeenCalledWith({ fid: 99 });
  });

  it("returns unavailable without unhandled rejections when both host compose and clipboard fail", async () => {
    const failingSdk: MiniAppActionsClient = {
      isInMiniApp: async () => true,
      actions: {
        composeCast: async () => {
          throw new Error("Host rejected composeCast");
        },
        viewProfile: async () => undefined,
      },
    };

    const outcome = await composeCandidateIntro({
      text: "Intro cast",
      inMiniApp: true,
      loadSdk: async () => failingSdk,
      copyText: async () => {
        throw new Error("Clipboard unavailable");
      },
    });

    expect(outcome).toBe("unavailable");
  });
});

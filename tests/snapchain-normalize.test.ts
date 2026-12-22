import { describe, expect, it } from "vitest";

import {
  normalizeCastsResponse,
  normalizeLinksResponse,
  normalizeUserDataResponse,
} from "../src/lib/farcaster/snapchain";

describe("Snapchain normalization", () => {
  it("accepts numeric user data types", () => {
    const result = normalizeUserDataResponse({
      messages: [
        {
          data: {
            userDataBody: { type: 1, value: "https://cdn.example.com/avatars/overlap.png" },
          },
        },
        {
          data: {
            userDataBody: { type: 6, value: "overlap" },
          },
        },
        {
          data: {
            userDataBody: { type: 2, value: "Overlap App" },
          },
        },
        {
          data: {
            userDataBody: { type: 3, value: "Discovery, not clout." },
          },
        },
      ],
    });

    expect(result).toEqual({
      pfpUrl: "https://cdn.example.com/avatars/overlap.png",
      username: "overlap",
      displayName: "Overlap App",
      bio: "Discovery, not clout.",
    });
  });

  it("ignores unsupported profile photo URLs", () => {
    const result = normalizeUserDataResponse({
      messages: [
        {
          data: {
            userDataBody: { type: 1, value: "javascript:alert('xss')" },
          },
        },
      ],
    });

    expect(result).toEqual({});
  });

  it("normalizes Farcaster-epoch cast timestamps and channel ids", () => {
    const result = normalizeCastsResponse({
      messages: [
        {
          data: {
            timestamp: 1,
            castAddBody: {
              text: "hello from a channel",
              parentUrl: "https://warpcast.com/~/channel/miniapps",
            },
          },
        },
      ],
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      text: "hello from a channel",
      channelId: "miniapps",
      isReply: true,
      timestamp: "2021-01-01T00:00:01.000Z",
    });
  });

  it("preserves post-2021 Farcaster-epoch timestamps while supporting Unix seconds and milliseconds", () => {
    const farcaster2026Seconds =
      (Date.UTC(2026, 2, 20, 10, 0, 0) - Date.UTC(2021, 0, 1, 0, 0, 0)) / 1000;
    const unixSeconds = Date.UTC(2026, 2, 20, 10, 0, 0) / 1000;
    const unixMilliseconds = Date.UTC(2026, 2, 20, 10, 0, 0);

    const result = normalizeCastsResponse({
      messages: [
        {
          data: {
            timestamp: farcaster2026Seconds,
            castAddBody: { text: "Farcaster epoch number" },
          },
        },
        {
          data: {
            timestamp: String(farcaster2026Seconds),
            castAddBody: { text: "Farcaster epoch string" },
          },
        },
        {
          data: {
            timestamp: unixSeconds,
            castAddBody: { text: "Unix seconds" },
          },
        },
        {
          data: {
            timestamp: unixMilliseconds,
            castAddBody: { text: "Unix milliseconds" },
          },
        },
      ],
    });

    expect(result.map((cast) => cast.timestamp)).toEqual([
      "2026-03-20T10:00:00.000Z",
      "2026-03-20T10:00:00.000Z",
      "2026-03-20T10:00:00.000Z",
      "2026-03-20T10:00:00.000Z",
    ]);
  });

  it("ignores blank, negative, and non-finite cast timestamps without throwing", () => {
    const result = normalizeCastsResponse({
      messages: [
        { data: { timestamp: "", castAddBody: { text: "empty" } } },
        { data: { timestamp: "   ", castAddBody: { text: "spaces" } } },
        { data: { timestamp: -1, castAddBody: { text: "negative number" } } },
        { data: { timestamp: "-5", castAddBody: { text: "negative string" } } },
        { data: { timestamp: Number.NaN, castAddBody: { text: "nan" } } },
        { data: { timestamp: Number.POSITIVE_INFINITY, castAddBody: { text: "inf" } } },
      ],
    });

    expect(result.map((cast) => cast.timestamp)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("normalizes link target fids from strings or numbers", () => {
    const result = normalizeLinksResponse({
      messages: [
        { data: { linkBody: { targetFid: 42 } } },
        { data: { linkBody: { targetFid: "84" } } },
      ],
    });

    expect(result).toEqual([42, 84]);
  });
});

import type {
  CandidateProfile,
  EcosystemTag,
  InterestTag,
  SnapchainCast,
  SnapchainLiveBundle,
  ViewerProfile,
} from "@/lib/types";
import { ecosystemOptions, interestOptions } from "@/lib/taxonomy";

const farcasterEpochMs = Date.UTC(2021, 0, 1, 0, 0, 0, 0);
const unixMillisecondsThreshold = 1_000_000_000_000;
const unixSecondsThreshold = 1_000_000_000;
const dayMs = 24 * 60 * 60 * 1000;

const interestSignals: Record<InterestTag, RegExp[]> = {
  ai: [/\bai\b/i, /\bllm\b/i, /\bmodel\b/i, /\binference\b/i],
  defi: [/\bdefi\b/i, /\byield\b/i, /\bswap\b/i, /\bliquidity\b/i],
  trading: [/\btrading\b/i, /\btrade\b/i, /\borderflow\b/i, /\bperps?\b/i],
  memes: [/\bmeme(s)?\b/i, /\bshitpost\b/i],
  agents: [/\bagent(ic)?\b/i, /\bautonomous\b/i],
  content: [/\bcontent\b/i, /\bnarrative\b/i, /\bdistribution\b/i],
  mini_apps: [/\bmini[\s-]?apps?\b/i, /\bframe(s)?\b/i],
  nfts: [/\bnft(s)?\b/i, /\bcollectible(s)?\b/i],
  gaming: [/\bgaming\b/i, /\bgame\b/i, /\bplayable\b/i],
  socialfi: [/\bsocialfi\b/i, /\bsocial graph\b/i, /\bcreator economy\b/i],
};

const ecosystemSignals: Record<EcosystemTag, RegExp[]> = {
  btc_maxi: [/\bbtc\b/i, /\bbitcoin\b/i],
  eth_mainnet: [/\beth\b/i, /\bethereum\b/i, /\bmainnet\b/i],
  base: [/\bbase\b/i],
  solana: [/\bsolana\b/i, /\bsol\b/i],
  hyperliquid: [/\bhyperliquid\b/i, /\bhype\b/i],
};

function toIsoTimestamp(timestampMs: number) {
  if (!Number.isFinite(timestampMs)) {
    return undefined;
  }

  const date = new Date(timestampMs);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function normalizeTimestamp(value: unknown): string | undefined {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) {
      return undefined;
    }

    if (value >= unixMillisecondsThreshold) {
      return toIsoTimestamp(value);
    }

    if (value >= unixSecondsThreshold) {
      return toIsoTimestamp(value * 1000);
    }

    return toIsoTimestamp(farcasterEpochMs + value * 1000);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();

    if (!trimmed) {
      return undefined;
    }

    const parsed = Number(trimmed);

    if (!Number.isNaN(parsed)) {
      return normalizeTimestamp(parsed);
    }

    const isoParsed = Date.parse(trimmed);

    if (!Number.isNaN(isoParsed)) {
      return toIsoTimestamp(isoParsed);
    }
  }

  return undefined;
}

export function extractSignalsFromCasts(casts: string[]) {
  const extractedInterests = interestOptions
    .filter((interest) =>
      interestSignals[interest.id].some((pattern) =>
        casts.some((cast) => pattern.test(cast)),
      ),
    )
    .map((interest) => interest.id);

  const extractedEcosystems = ecosystemOptions
    .filter((ecosystem) =>
      ecosystemSignals[ecosystem.id].some((pattern) =>
        casts.some((cast) => pattern.test(cast)),
      ),
    )
    .map((ecosystem) => ecosystem.id);

  return { extractedInterests, extractedEcosystems };
}

function messageList(raw: unknown) {
  if (!raw || typeof raw !== "object") {
    return [];
  }

  if (Array.isArray((raw as { messages?: unknown }).messages)) {
    return (raw as { messages: unknown[] }).messages;
  }

  if ("data" in (raw as Record<string, unknown>)) {
    return [raw];
  }

  return [];
}

function normalizeUserDataType(value: unknown) {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const numeric = Number(value);

  if (!Number.isNaN(numeric)) {
    return numeric;
  }

  switch (value) {
    case "USER_DATA_TYPE_PFP":
      return 1;
    case "USER_DATA_TYPE_DISPLAY":
      return 2;
    case "USER_DATA_TYPE_BIO":
      return 3;
    case "USER_DATA_TYPE_URL":
      return 5;
    case "USER_DATA_TYPE_USERNAME":
      return 6;
    default:
      return undefined;
  }
}

function normalizeProfileImageUrl(value: string) {
  try {
    const url = new URL(value);

    return url.protocol === "http:" || url.protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}

function parseIsoTimestamp(value: string | undefined) {
  if (typeof value !== "string") {
    return null;
  }

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function utcDayKey(timestampMs: number) {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

function deriveRecentActivity(casts: readonly SnapchainCast[], now = Date.now()) {
  const timedCasts = casts
    .map((cast) => {
      const timestampMs = parseIsoTimestamp(cast.timestamp);

      if (timestampMs === null || timestampMs > now) {
        return null;
      }

      return {
        ...cast,
        timestampMs,
      };
    })
    .filter(
      (
        cast,
      ): cast is SnapchainCast & {
        timestampMs: number;
      } => cast !== null,
    );

  if (timedCasts.length === 0) {
    return null;
  }

  const recentWeekStart = now - 7 * dayMs;
  const recentMonthStart = now - 30 * dayMs;
  const weeklyCasts = timedCasts.filter((cast) => cast.timestampMs >= recentWeekStart);
  const monthlyCasts = timedCasts.filter((cast) => cast.timestampMs >= recentMonthStart);

  return {
    castsLast7d: weeklyCasts.length,
    repliesLast7d: weeklyCasts.filter((cast) => cast.isReply).length,
    activeDays7d: new Set(weeklyCasts.map((cast) => utcDayKey(cast.timestampMs))).size,
    activeDays30d: new Set(monthlyCasts.map((cast) => utcDayKey(cast.timestampMs))).size,
  };
}

export function normalizeUserDataResponse(raw: unknown) {
  const profile: Partial<SnapchainLiveBundle> = {};

  for (const message of messageList(raw)) {
    const base =
      message && typeof message === "object"
        ? (message as { data?: Record<string, unknown> }).data ??
          (message as Record<string, unknown>)
        : undefined;

    if (!base || typeof base !== "object") {
      continue;
    }

    const body = (base as { userDataBody?: Record<string, unknown> }).userDataBody;
    const type = normalizeUserDataType(body?.type);
    const value = body?.value;

    if (typeof value !== "string") {
      continue;
    }

    switch (type) {
      case 1:
        profile.pfpUrl = normalizeProfileImageUrl(value);
        break;
      case 2:
        profile.displayName = value;
        break;
      case 3:
        profile.bio = value;
        break;
      case 6:
        profile.username = value;
        break;
      default:
        break;
    }
  }

  return profile;
}

function extractChannelId(parentUrl: unknown) {
  if (typeof parentUrl !== "string") {
    return undefined;
  }

  try {
    const url = new URL(parentUrl);
    const pathname = url.pathname.replace(/\/+$/, "");
    const parts = pathname.split("/").filter(Boolean);
    return parts.at(-1)?.toLowerCase();
  } catch {
    return undefined;
  }
}

export function normalizeCastsResponse(raw: unknown) {
  return messageList(raw).reduce<SnapchainCast[]>((casts, message) => {
      const base =
        message && typeof message === "object"
          ? (message as { data?: Record<string, unknown> }).data ??
            (message as Record<string, unknown>)
          : undefined;

      if (!base || typeof base !== "object") {
        return casts;
      }

      const castAddBody = (base as { castAddBody?: Record<string, unknown> }).castAddBody;
      const text = castAddBody?.text;

      if (typeof text !== "string") {
        return casts;
      }

      casts.push({
        text,
        timestamp: normalizeTimestamp((base as { timestamp?: unknown }).timestamp),
        isReply:
          Boolean(castAddBody?.parentCastId) ||
          typeof castAddBody?.parentUrl === "string",
        channelId: extractChannelId(castAddBody?.parentUrl),
      });

      return casts;
    }, []);
}

export function normalizeLinksResponse(raw: unknown) {
  return messageList(raw)
    .map((message) => {
      const base =
        message && typeof message === "object"
          ? (message as { data?: Record<string, unknown> }).data ??
            (message as Record<string, unknown>)
          : undefined;

      if (!base || typeof base !== "object") {
        return null;
      }

      const linkBody = (base as { linkBody?: Record<string, unknown> }).linkBody;
      const targetFid = linkBody?.targetFid;

      if (typeof targetFid === "number") {
        return targetFid;
      }

      if (typeof targetFid === "string") {
        const parsed = Number(targetFid);
        return Number.isNaN(parsed) ? null : parsed;
      }

      return null;
    })
    .filter((targetFid): targetFid is number => targetFid !== null);
}

export class SnapchainHttpClient {
  constructor(private readonly baseUrl: string) {}

  private async fetchJson(path: string) {
    const response = await fetch(new URL(path, this.baseUrl), {
      signal: AbortSignal.timeout(5_000),
      next: { revalidate: 300 },
    });

    if (!response.ok) {
      throw new Error(`Snapchain request failed for ${path}: ${response.status}`);
    }

    return response.json();
  }

  async fetchUserBundle(fid: number): Promise<SnapchainLiveBundle> {
    const [userData, casts, following, followers] = await Promise.all([
      this.fetchJson(`/v1/userDataByFid?fid=${fid}`),
      this.fetchJson(`/v1/castsByFid?fid=${fid}&reverse=true&pageSize=25`),
      this.fetchJson(`/v1/linksByFid?fid=${fid}&link_type=follow&pageSize=200`),
      this.fetchJson(
        `/v1/linksByTargetFid?target_fid=${fid}&link_type=follow&pageSize=200`,
      ),
    ]);

    const profile = normalizeUserDataResponse(userData);
    const normalizedCasts = normalizeCastsResponse(casts);

    return {
      fid,
      ...profile,
      casts: normalizedCasts,
      followingFids: normalizeLinksResponse(following),
      followerCount: normalizeLinksResponse(followers).length,
      lastActiveAt:
        normalizedCasts.find((cast) => typeof cast.timestamp === "string")
          ?.timestamp ?? undefined,
    };
  }
}

function mergeLiveSignals<T extends CandidateProfile | ViewerProfile>(
  actor: T,
  liveBundle: SnapchainLiveBundle,
) {
  const casts = liveBundle.casts.slice(0, 3).map((cast) => cast.text);
  const extracted = extractSignalsFromCasts(casts);
  const recentActivity = deriveRecentActivity(liveBundle.casts);
  const liveChannels = liveBundle.casts
    .map((cast) => cast.channelId)
    .filter((channelId): channelId is string => typeof channelId === "string");

  return {
    ...actor,
    username: liveBundle.username ?? actor.username,
    displayName: liveBundle.displayName ?? actor.displayName,
    bio: liveBundle.bio ?? actor.bio,
    avatar: liveBundle.pfpUrl
      ? {
          ...actor.avatar,
          imageUrl: liveBundle.pfpUrl,
        }
      : actor.avatar,
    activity: {
      ...actor.activity,
      sampleCasts: casts.length > 0 ? casts : actor.activity.sampleCasts,
      extractedInterests:
        extracted.extractedInterests.length > 0
          ? extracted.extractedInterests
          : actor.activity.extractedInterests,
      extractedEcosystems:
        extracted.extractedEcosystems.length > 0
          ? extracted.extractedEcosystems
          : actor.activity.extractedEcosystems,
      channels: liveChannels.length > 0 ? [...new Set(liveChannels)] : actor.activity.channels,
      castsLast7d: recentActivity?.castsLast7d ?? actor.activity.castsLast7d,
      repliesLast7d: recentActivity?.repliesLast7d ?? actor.activity.repliesLast7d,
      activeDays7d: recentActivity?.activeDays7d ?? actor.activity.activeDays7d,
      activeDays30d: recentActivity?.activeDays30d ?? actor.activity.activeDays30d,
      lastActiveAt: liveBundle.lastActiveAt ?? actor.activity.lastActiveAt,
      followingFids:
        liveBundle.followingFids.length > 0
          ? liveBundle.followingFids
          : actor.activity.followingFids,
      followerCount: Math.max(actor.activity.followerCount, liveBundle.followerCount),
    },
  };
}

export async function hydrateWithSnapchain<T extends CandidateProfile | ViewerProfile>(
  actor: T,
  client: SnapchainHttpClient,
) {
  if (actor.fid === null) {
    return actor;
  }

  try {
    const liveBundle = await client.fetchUserBundle(actor.fid);
    return mergeLiveSignals(actor, liveBundle);
  } catch {
    return actor;
  }
}

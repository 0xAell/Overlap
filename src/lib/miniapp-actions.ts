export interface MiniAppActionsClient {
  isInMiniApp: () => Promise<boolean>;
  actions: {
    composeCast: (options: { text: string }) => Promise<unknown>;
    viewProfile: (options: { fid: number }) => Promise<unknown>;
  };
}

export function buildProfileUrl(username: string) {
  return `https://warpcast.com/${encodeURIComponent(username.replace(/^@+/, ""))}`;
}

export async function openCandidateProfile({
  fid,
  inMiniApp,
  loadSdk,
  openUrl,
  username,
}: {
  fid: number | null;
  inMiniApp?: boolean;
  loadSdk: () => Promise<MiniAppActionsClient>;
  openUrl: (url: string) => void;
  username: string;
}) {
  if (fid !== null && inMiniApp !== false) {
    try {
      const sdk = await loadSdk();
      const hosted =
        inMiniApp === true ? true : await sdk.isInMiniApp().catch(() => false);

      if (hosted) {
        await sdk.actions.viewProfile({ fid });
        return "miniapp" as const;
      }
    } catch {
      // Fall through to the public profile URL outside or on failed Mini App action.
    }
  }

  openUrl(buildProfileUrl(username));
  return "web" as const;
}

export async function composeCandidateIntro({
  copyText,
  inMiniApp,
  loadSdk,
  text,
}: {
  copyText: (text: string) => Promise<void> | void;
  inMiniApp?: boolean;
  loadSdk: () => Promise<MiniAppActionsClient>;
  text: string;
}) {
  if (inMiniApp !== false) {
    try {
      const sdk = await loadSdk();
      const hosted =
        inMiniApp === true ? true : await sdk.isInMiniApp().catch(() => false);

      if (hosted) {
        await sdk.actions.composeCast({ text });
        return "miniapp" as const;
      }
    } catch {
      // Fall through to clipboard copy outside or on failed Mini App action.
    }
  }

  try {
    await copyText(text);
    return "clipboard" as const;
  } catch {
    return "unavailable" as const;
  }
}

"use client";

import { sdk } from "@farcaster/miniapp-sdk";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CircleAlert,
  CheckCircle2,
  Hammer,
  LoaderCircle,
  Palette,
  Sparkles,
  TrendingUp,
  Wallet,
  Waypoints,
} from "lucide-react";

import { MatchCard } from "@/components/match-card";
import { rankMatches } from "@/lib/scoring/overlap";
import {
  ecosystemIds,
  ecosystemLabels,
  ecosystemOptions,
  interestIds,
  interestLabels,
  offeringIds,
  offeringLabels,
  roleIds,
  roleLabels,
  roleOptions,
  seekingIds,
  seekingLabels,
} from "@/lib/taxonomy";
import type {
  CatalogSnapshot,
  DiscoveryProfile,
  EcosystemTag,
  InterestTag,
  OfferingIntent,
  Role,
  SeekingIntent,
  ViewerProfile,
} from "@/lib/types";
import {
  formatAddress,
  getWalletErrorMessage,
  normalizeAccountList,
  requestAccounts,
  type EthereumProvider,
} from "@/lib/wallet";
import {
  resolveWalletGateState,
  type WalletGateState,
} from "@/lib/wallet-gate";
import { cn, toggleInList } from "@/lib/utils";

const storageKey = "overlap.onboarding-profile.v1";

const defaultProfile: DiscoveryProfile = {
  roles: [],
  ecosystems: ["eth_mainnet"],
  interests: [],
  seeking: [],
  offering: [],
  about: "",
  building: "",
};

const stepMeta = [
  {
    step: "Step 1 of 2",
    lead: "What's your",
    accent: "role?",
    copy: "Pick what you do. You can choose more than one role.",
  },
  {
    step: "Step 2 of 2",
    lead: "Which chains",
    accent: "do you use?",
    copy: "Choose the networks you use or want to build on.",
  },
] as const;

const roleColors: Record<Role, string> = {
  builder: "#3B82F6",
  trader: "#8B5CF6",
  creator: "#22C55E",
  artist: "#F59E0B",
};

const ecosystemColors: Record<EcosystemTag, string> = {
  btc_maxi: "#F7931A",
  eth_mainnet: "#627EEA",
  base: "#0052FF",
  solana: "#9945FF",
  hyperliquid: "#00F5FF",
};

const roleIcons = {
  builder: Hammer,
  trader: TrendingUp,
  creator: Sparkles,
  artist: Palette,
} as const;

const roleInterestDefaults: Record<Role, readonly InterestTag[]> = {
  builder: ["ai", "mini_apps", "agents"],
  trader: ["trading", "defi", "agents"],
  creator: ["content", "memes", "socialfi"],
  artist: ["nfts", "content", "memes"],
};

const ecosystemInterestDefaults: Partial<Record<EcosystemTag, readonly InterestTag[]>> = {
  eth_mainnet: ["defi"],
  base: ["mini_apps", "content"],
  solana: ["gaming", "nfts"],
  hyperliquid: ["trading", "agents"],
};

const roleSeekingDefaults: Record<Role, readonly SeekingIntent[]> = {
  builder: ["feedback", "brainstorm"],
  trader: ["feedback", "brainstorm"],
  creator: ["distribution", "brainstorm"],
  artist: ["brainstorm", "distribution"],
};

const roleOfferingDefaults: Record<Role, readonly OfferingIntent[]> = {
  builder: ["build", "brainstorm"],
  trader: ["feedback", "brainstorm"],
  creator: ["distribution", "brainstorm"],
  artist: ["design", "brainstorm"],
};

interface OverlapAppProps {
  catalog: CatalogSnapshot;
}

export function OverlapApp({ catalog }: OverlapAppProps) {
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<DiscoveryProfile>(defaultProfile);
  const [showMatches, setShowMatches] = useState(false);
  const [walletGateState, setWalletGateState] = useState<WalletGateState>("checking");
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletError, setWalletError] = useState("");
  const [isMiniAppHost, setIsMiniAppHost] = useState(false);
  const [isConnectingWallet, setIsConnectingWallet] = useState(false);
  const hasCalledReadyRef = useRef(false);
  const providerRef = useRef<EthereumProvider | null>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!stepHeading.current) return;
    window.scrollTo(0, 0);
    stepHeading.current.focus({ preventScroll: true });
  }, [step, showMatches]);

  useEffect(() => {
    if (hasCalledReadyRef.current) {
      return;
    }

    hasCalledReadyRef.current = true;
    void sdk.actions.ready().catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsubscribeAccountsChanged: (() => void) | undefined;

    async function detectWalletConnection() {
      try {
        const inMiniApp = await sdk.isInMiniApp().catch(() => false);

        if (cancelled) {
          return;
        }

        setIsMiniAppHost(inMiniApp);

        if (!inMiniApp) {
          providerRef.current = null;
          setWalletAddress(null);
          setWalletGateState(
            resolveWalletGateState({
              inMiniApp,
              hasProvider: false,
              accounts: [],
            }),
          );
          setWalletError("");
          return;
        }

        const provider = (await sdk.wallet.getEthereumProvider()) as
          | EthereumProvider
          | undefined;

        if (cancelled) {
          return;
        }

        if (!provider) {
          providerRef.current = null;
          setWalletGateState(
            resolveWalletGateState({
              inMiniApp,
              hasProvider: false,
              accounts: [],
            }),
          );
          return;
        }

        providerRef.current = provider;

        const applyAccounts = (value: unknown) => {
          const accounts = normalizeAccountList(value);
          const [nextAddress] = accounts;
          setWalletAddress(nextAddress ?? null);
          setWalletGateState(
            resolveWalletGateState({
              inMiniApp,
              hasProvider: true,
              accounts,
            }),
          );
          setWalletError("");
        };

        try {
          const accounts = await requestAccounts(provider, "eth_accounts");

          if (cancelled) {
            return;
          }

          applyAccounts(accounts);
        } catch {
          if (!cancelled) {
            setWalletGateState(
              resolveWalletGateState({
                inMiniApp,
                hasProvider: true,
                accounts: [],
              }),
            );
          }
        }

        const handleAccountsChanged = (accounts: unknown) => {
          if (!cancelled) {
            applyAccounts(accounts);
          }
        };

        provider.on?.("accountsChanged", handleAccountsChanged);
        unsubscribeAccountsChanged = () => {
          provider.removeListener?.("accountsChanged", handleAccountsChanged);
        };
      } catch (error) {
        if (!cancelled) {
          setWalletGateState("unsupported");
          setWalletError(getWalletErrorMessage(error));
        }
      }
    }

    void detectWalletConnection();

    return () => {
      cancelled = true;
      unsubscribeAccountsChanged?.();
    };
  }, []);

  useEffect(() => {
    const stored = window.localStorage.getItem(storageKey);

    if (!stored) {
      return;
    }

    try {
      const parsed = JSON.parse(stored) as Partial<DiscoveryProfile>;
      const frameId = window.requestAnimationFrame(() => {
        setProfile({
          ...defaultProfile,
          roles: sanitizeSelections(parsed.roles ?? defaultProfile.roles, roleIds, 4),
          ecosystems: sanitizeSelections(
            parsed.ecosystems ?? defaultProfile.ecosystems,
            ecosystemIds,
            5,
          ),
          interests: sanitizeSelections(
            parsed.interests ?? defaultProfile.interests,
            interestIds,
            6,
          ),
          seeking: sanitizeSelections(parsed.seeking ?? defaultProfile.seeking, seekingIds, 6),
          offering: sanitizeSelections(
            parsed.offering ?? defaultProfile.offering,
            offeringIds,
            6,
          ),
          about: sanitizeText(parsed.about),
          building: sanitizeText(parsed.building),
        });
      });

      return () => {
        window.cancelAnimationFrame(frameId);
      };
    } catch {
      // Ignore malformed local storage and keep the default profile.
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(storageKey, JSON.stringify(profile));
  }, [profile]);

  const resolvedDiscovery = useMemo(
    () => resolveDiscoveryProfile(profile, catalog.viewerSeed.discovery),
    [catalog.viewerSeed.discovery, profile],
  );

  const viewer = useMemo<ViewerProfile>(
    () => ({
      ...catalog.viewerSeed,
      discovery: resolvedDiscovery,
    }),
    [catalog.viewerSeed, resolvedDiscovery],
  );

  const rankedMatches = useMemo(
    () => rankMatches(viewer, catalog.candidates).slice(0, 6),
    [catalog.candidates, viewer],
  );

  const featuredMatch = rankedMatches[0] ?? null;
  const supportingMatches = featuredMatch ? rankedMatches.slice(1) : rankedMatches;

  const selectedRoleLabels = useMemo(
    () => resolvedDiscovery.roles.map((role) => roleLabels[role]),
    [resolvedDiscovery.roles],
  );
  const selectedEcosystemLabels = useMemo(
    () => resolvedDiscovery.ecosystems.map((ecosystem) => ecosystemLabels[ecosystem]),
    [resolvedDiscovery.ecosystems],
  );
  const selectedInterestLabels = useMemo(
    () => resolvedDiscovery.interests.map((interest) => interestLabels[interest]),
    [resolvedDiscovery.interests],
  );
  const selectedSeekingLabels = useMemo(
    () => resolvedDiscovery.seeking.map((item) => seekingLabels[item]),
    [resolvedDiscovery.seeking],
  );
  const selectedOfferingLabels = useMemo(
    () => resolvedDiscovery.offering.map((item) => offeringLabels[item]),
    [resolvedDiscovery.offering],
  );
  const isPreviewMode = walletGateState === "preview";

  const canContinue = step === 0 ? profile.roles.length > 0 : profile.ecosystems.length > 0;

  function toggleRole(role: Role) {
    setShowMatches(false);
    setProfile((current) => ({
      ...current,
      roles: toggleInList(current.roles, role),
    }));
  }

  function toggleEcosystem(ecosystem: EcosystemTag) {
    setShowMatches(false);
    setProfile((current) => ({
      ...current,
      ecosystems: toggleInList(current.ecosystems, ecosystem),
    }));
  }

  function handleContinue() {
    if (step < stepMeta.length - 1) {
      setShowMatches(false);
      setStep((current) => current + 1);
      return;
    }

    setShowMatches(true);
  }

  function handleBack() {
    if (showMatches) {
      setShowMatches(false);
      return;
    }

    setStep((current) => Math.max(0, current - 1));
  }

  async function handleConnectWallet() {
    setIsConnectingWallet(true);
    setWalletError("");

    try {
      const provider = providerRef.current;

      if (!provider) {
        throw new Error(
          isMiniAppHost
            ? "This Farcaster host does not expose wallet connection."
            : "Open Overlap inside Farcaster to connect your wallet.",
        );
      }

      const accounts = await requestAccounts(provider, "eth_requestAccounts");
      const [nextAddress] = normalizeAccountList(accounts);

      if (!nextAddress) {
        throw new Error("Wallet connection completed without returning an address.");
      }

      setWalletAddress(nextAddress);
      setWalletGateState("connected");
    } catch (error) {
      setWalletGateState(providerRef.current ? "needs_connection" : "unsupported");
      setWalletError(getWalletErrorMessage(error));
    } finally {
      setIsConnectingWallet(false);
    }
  }

  if (walletGateState === "checking") {
    return (
      <AppShell stepLabel="Wallet">
        <main className="mx-auto flex min-h-screen max-w-md flex-col px-6 pt-24 pb-32">
          <section className="flex flex-1 flex-col items-center justify-center text-center">
            <div className="glass-card inline-flex h-20 w-20 items-center justify-center rounded-[28px]">
              <LoaderCircle className="h-8 w-8 animate-spin text-[#bf9cff]" />
            </div>
            <h1 className="mt-8 text-4xl leading-tight font-extrabold tracking-tight text-on-surface">
              Checking your{" "}
              <span className="bg-gradient-to-br from-primary to-secondary bg-clip-text text-transparent">
                wallet
              </span>
            </h1>
            <p className="mt-3 max-w-sm text-base leading-relaxed text-on-surface-variant">
              Looking for a wallet already connected to Farcaster.
            </p>
          </section>
        </main>
      </AppShell>
    );
  }

  if (walletGateState !== "connected" && walletGateState !== "preview") {
    return (
      <AppShell stepLabel="Connect">
        <main className="mx-auto flex min-h-screen max-w-md flex-col px-6 pt-24 pb-32">
          <section className="mb-10">
            <h1 className="mb-3 text-4xl leading-tight font-extrabold tracking-tight text-on-surface">
              Connect your{" "}
              <span className="bg-gradient-to-br from-primary to-secondary bg-clip-text text-transparent">
                wallet
              </span>
            </h1>
            <p className="text-base leading-relaxed text-on-surface-variant">
              Use your Farcaster wallet to open Overlap in the Mini App.
            </p>
          </section>

          <section className="glass-card rounded-[28px] p-5">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[20px] bg-gradient-to-br from-primary to-secondary text-white shadow-[0_0_24px_rgba(127,50,227,0.34)]">
                <Wallet className="h-6 w-6" strokeWidth={2.2} />
              </div>
              <div>
                <h2 className="text-base font-bold text-on-surface">How matching works</h2>
                <p className="mt-2 text-sm leading-6 text-on-surface-variant">
                  The prototype compares your choices with a small collection of profiles.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-3 text-sm leading-6 text-on-surface-variant">
              <InfoRow copy="Choose your roles and the chains you use." />
              <InfoRow copy="Check which interests the app suggests for you." />
              <InfoRow copy="See what you share with each person and what you could offer one another." />
            </div>

            {walletError ? (
              <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-300/20 bg-amber-300/8 px-4 py-3 text-sm text-amber-100">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <p>{walletError}</p>
              </div>
            ) : null}

            {!isMiniAppHost && walletGateState === "unsupported" ? (
              <div className="mt-5 rounded-2xl border border-white/8 bg-white/4 px-4 py-3 text-sm leading-6 text-on-surface-variant">
                Open the app inside Farcaster to access the embedded wallet provider.
              </div>
            ) : null}
          </section>

          <footer className="mt-auto pt-10">
            <button
              type="button"
              onClick={handleConnectWallet}
              disabled={isConnectingWallet || walletGateState === "unsupported"}
              className={cn(
                "flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-primary to-secondary py-5 text-lg font-bold text-white shadow-2xl transition-all duration-200",
                !isConnectingWallet && walletGateState !== "unsupported"
                  ? "hover:brightness-110 active:scale-[0.98]"
                  : "cursor-not-allowed opacity-45",
              )}
            >
              {isConnectingWallet ? (
                <>
                  <LoaderCircle className="h-5 w-5 animate-spin" />
                  Connecting wallet
                </>
              ) : walletGateState === "unsupported" ? (
                "Wallet unavailable"
              ) : (
                <>
                  Connect wallet
                  <ArrowRight className="h-5 w-5" />
                </>
              )}
            </button>
          </footer>
        </main>
      </AppShell>
    );
  }

  if (showMatches) {
    return (
      <AppShell stepLabel="Matches">
        <main className="mx-auto flex min-h-screen max-w-md flex-col px-6 pt-24 pb-16">
          <section className="mb-8">
            <h1
              ref={stepHeading}
              tabIndex={-1}
              className="mb-3 text-4xl leading-tight font-extrabold tracking-tight text-on-surface"
            >
              Your{" "}
              <span className="bg-gradient-to-br from-primary to-secondary bg-clip-text text-transparent">
                matches
              </span>
            </h1>
            <p className="text-base leading-relaxed text-on-surface-variant">
              Each card explains why someone might be a good fit for your project.
            </p>
            {walletAddress ? (
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/8 bg-white/4 px-3 py-1.5 text-[11px] font-semibold tracking-[0.22em] text-on-surface-variant uppercase">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
                {formatAddress(walletAddress)}
              </div>
            ) : null}
            {isPreviewMode ? <PreviewModeBanner className="mt-5" /> : null}
          </section>

          <section className="glass-card rounded-[28px] p-5">
            <div className="mb-5 flex items-center gap-2">
              <span className="h-6 w-1.5 rounded-full bg-[#7F32E3]" />
              <h2 className="text-base font-bold text-on-surface">Your matching profile</h2>
            </div>
            <p className="mb-5 text-sm leading-6 text-on-surface-variant">
              You chose the roles and chains. Overlap used them to suggest interests
              and ways you might work together.
            </p>
            <SummaryRow label="Roles" values={selectedRoleLabels} fallback="Select at least one role." />
            <SummaryRow
              label="Blockchains"
              values={selectedEcosystemLabels}
              fallback="Select at least one chain."
            />
            <SummaryRow
              label="Interests"
              values={selectedInterestLabels}
              fallback="No interests selected."
            />
            <SummaryRow
              label="Seeking"
              values={selectedSeekingLabels}
              fallback="No requests yet."
            />
            <SummaryRow
              label="Offering"
              values={selectedOfferingLabels}
              fallback="No offers yet."
            />
          </section>

          <section className="mt-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-on-surface">Top matches</h2>
                <p className="mt-1 text-sm text-on-surface-variant">
                  {rankedMatches.length === 1 ? "1 profile" : `${rankedMatches.length} profiles`} from this sample.
                </p>
              </div>
            </div>

            {featuredMatch ? (
              <div className="space-y-4">
                <MatchCard match={featuredMatch} featured />
                {supportingMatches.map((match) => (
                  <MatchCard key={match.candidate.id} match={match} />
                ))}
              </div>
            ) : (
              <div className="glass-card rounded-[28px] p-5 text-sm leading-6 text-on-surface-variant">
                No matches yet. Try another role or chain.
              </div>
            )}
          </section>

          <footer className="mt-8 pt-2">
            <button
              type="button"
              onClick={handleBack}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/6 py-4 text-sm font-semibold text-on-surface transition hover:bg-white/10"
            >
              Edit profile
            </button>
          </footer>
        </main>
      </AppShell>
    );
  }

  return (
    <AppShell stepLabel={stepMeta[step].step}>
      <main className="mx-auto flex min-h-screen max-w-md flex-col px-6 pt-24 pb-32">
        <section className="mb-10">
          <h1
            ref={stepHeading}
            tabIndex={-1}
            className="mb-3 text-4xl leading-tight font-extrabold tracking-tight text-on-surface"
          >
            {stepMeta[step].lead}{" "}
            <span className="bg-gradient-to-br from-primary to-secondary bg-clip-text text-transparent">
              {stepMeta[step].accent}
            </span>
          </h1>
          <p className="text-base leading-relaxed text-on-surface-variant">
            {stepMeta[step].copy}
          </p>
          {walletAddress ? (
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/8 bg-white/4 px-3 py-1.5 text-[11px] font-semibold tracking-[0.22em] text-on-surface-variant uppercase">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
              {formatAddress(walletAddress)}
            </div>
          ) : null}
          {isPreviewMode ? <PreviewModeBanner className="mt-5" /> : null}
        </section>

        <div className="flex-grow space-y-12">
          {step === 0 ? (
            <RoleSelectionSection
              options={roleOptions}
              selected={profile.roles}
              colors={roleColors}
              onToggle={toggleRole}
            />
          ) : null}

          {step === 1 ? (
            <SelectionSection
              label="Blockchains"
              options={ecosystemOptions}
              selected={profile.ecosystems}
              colors={ecosystemColors}
              onToggle={toggleEcosystem}
            />
          ) : null}

          <section className="glass-card rounded-[28px] p-5">
            <div className="mb-5 flex items-center gap-2">
              <span className="h-6 w-1.5 rounded-full bg-[#7F32E3]" />
              <h2 className="text-base font-bold text-on-surface">What happens next</h2>
            </div>
            <div className="space-y-3 text-sm leading-6 text-on-surface-variant">
              <InfoRow copy="Overlap uses your choices to suggest interests." />
              <InfoRow copy="It compares what you need with what each person offers." />
              <InfoRow copy="Change a selection to see who moves up the list." />
            </div>
          </section>
        </div>

        <footer className="mt-auto pt-10">
          {step > 0 ? (
            <button
              type="button"
              onClick={handleBack}
              className="mb-4 text-sm font-semibold text-on-surface-variant transition hover:text-on-surface"
            >
              Back
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleContinue}
            disabled={!canContinue}
            className={cn(
              "flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-primary to-secondary py-5 text-lg font-bold text-white shadow-2xl transition-all duration-200",
              canContinue
                ? "hover:brightness-110 active:scale-[0.98]"
                : "cursor-not-allowed opacity-45",
            )}
          >
            {step === stepMeta.length - 1 ? "See matches" : "Continue"}
            <ArrowRight className="h-5 w-5" />
          </button>
        </footer>
      </main>
    </AppShell>
  );
}

function AppShell({
  children,
  stepLabel,
}: {
  children: React.ReactNode;
  stepLabel: string;
}) {
  return (
    <div className="min-h-screen bg-background-page text-on-surface">
      <header className="fixed top-0 z-50 w-full bg-[#0f0d14]/96 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-md items-center justify-between px-6">
          <div className="flex items-center gap-2">
            <Waypoints className="h-6 w-6 text-[#855AD1]" strokeWidth={2.2} />
            <span className="text-xl font-black tracking-tight text-[#bf9cff]">
              Overlap
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="rounded bg-surface-container-highest px-2 py-1 text-[10px] font-bold tracking-widest text-on-surface-variant uppercase">
              {stepLabel}
            </span>
          </div>
        </div>
      </header>

      {children}
    </div>
  );
}

function InfoRow({ copy }: { copy: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#bf9cff]" />
      <p>{copy}</p>
    </div>
  );
}

function PreviewModeBanner({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-sky-300/18 bg-sky-300/10 px-4 py-3 text-sm leading-6 text-sky-100",
        className,
      )}
    >
      Preview mode uses sample profiles. You can try matching without a wallet.
    </div>
  );
}

function SummaryRow({
  fallback,
  label,
  values,
}: {
  fallback: string;
  label: string;
  values: string[];
}) {
  return (
    <div className="border-t border-white/6 py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="mb-2 text-[10px] font-bold tracking-widest text-on-surface-variant uppercase">
        {label}
      </div>
      <p className="text-sm leading-relaxed text-on-surface">
        {values.length > 0 ? values.join(" · ") : fallback}
      </p>
    </div>
  );
}

function sanitizeSelections<T extends string>(
  value: unknown,
  allowed: readonly T[],
  max: number,
) {
  if (!Array.isArray(value)) {
    return [];
  }

  const allowedSet = new Set(allowed);

  return value.filter((item): item is T => {
    return typeof item === "string" && allowedSet.has(item as T);
  }).slice(0, max);
}

function sanitizeText(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 160) : "";
}

function dedupeList<T extends string>(items: readonly T[]) {
  return [...new Set(items)];
}

function resolveDiscoveryProfile(
  profile: DiscoveryProfile,
  seedDiscovery: DiscoveryProfile,
): DiscoveryProfile {
  const inferredInterests = dedupeList([
    ...profile.interests,
    ...profile.roles.flatMap((role) => roleInterestDefaults[role]),
    ...profile.ecosystems.flatMap(
      (ecosystem) => ecosystemInterestDefaults[ecosystem] ?? [],
    ),
  ]).slice(0, 6);

  const inferredSeeking = dedupeList([
    ...profile.seeking,
    ...profile.roles.flatMap((role) => roleSeekingDefaults[role]),
  ]).slice(0, 6);

  const inferredOffering = dedupeList([
    ...profile.offering,
    ...profile.roles.flatMap((role) => roleOfferingDefaults[role]),
  ]).slice(0, 6);

  return {
    ...seedDiscovery,
    ...profile,
    roles: profile.roles,
    ecosystems: profile.ecosystems,
    interests: inferredInterests,
    seeking: inferredSeeking,
    offering: inferredOffering,
    about: profile.about || seedDiscovery.about,
    building: profile.building || seedDiscovery.building,
  };
}

function hexToRgba(hex: string, alpha: number) {
  const normalized = hex.replace("#", "");
  const value =
    normalized.length === 3
      ? normalized
          .split("")
          .map((part) => part + part)
          .join("")
      : normalized;
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function buildTokenStyle(color: string, selected: boolean) {
  if (selected) {
    return {
      backgroundImage: `linear-gradient(135deg, ${color}, ${hexToRgba(color, 0.8)})`,
      borderColor: hexToRgba(color, 0.35),
      boxShadow: `0 0 15px ${hexToRgba(color, 0.3)}`,
      color: "#ffffff",
    };
  }

  return {
    backgroundColor: hexToRgba(color, 0.1),
    borderColor: hexToRgba(color, 0.2),
    color,
  };
}

function RoleSelectionSection({
  colors,
  onToggle,
  options,
  selected,
}: {
  colors: Record<Role, string>;
  onToggle: (value: Role) => void;
  options: readonly (typeof roleOptions)[number][];
  selected: readonly Role[];
}) {
  return (
    <section>
      <div className="mb-6 flex items-center gap-2">
        <span className="h-6 w-1.5 rounded-full bg-[#7F32E3]" />
        <h2 className="text-sm font-bold text-on-surface">Main roles</h2>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4">
        {options.map((option) => {
          const isSelected = selected.includes(option.id);
          const Icon = roleIcons[option.id];
          const color = colors[option.id];

          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onToggle(option.id)}
              className="glass-card rounded-[24px] border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:brightness-110"
              style={{
                borderColor: isSelected
                  ? hexToRgba(color, 0.35)
                  : "rgba(195, 155, 255, 0.05)",
                boxShadow: isSelected ? `0 0 18px ${hexToRgba(color, 0.22)}` : undefined,
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-2xl"
                  style={{
                    background: isSelected
                      ? `linear-gradient(135deg, ${color}, ${hexToRgba(color, 0.8)})`
                      : hexToRgba(color, 0.14),
                    color: isSelected ? "#ffffff" : color,
                  }}
                >
                  <Icon className="h-5 w-5" strokeWidth={2.2} />
                </div>
                {isSelected ? (
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0"
                    style={{ color }}
                    strokeWidth={2.3}
                  />
                ) : null}
              </div>
              <div className="mt-4">
                <div className="text-base font-bold text-on-surface">{option.label}</div>
                <p className="mt-1 text-xs leading-5 text-on-surface-variant">
                  {option.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SelectionSection<T extends string>({
  colors,
  label,
  onToggle,
  options,
  selected,
}: {
  colors: Record<T, string>;
  label: string;
  onToggle: (value: T) => void;
  options: readonly { id: T; label: string }[];
  selected: readonly T[];
}) {
  return (
    <section>
      <div className="mb-6 flex items-center gap-2">
        <span className="h-6 w-1.5 rounded-full bg-[#7F32E3]" />
        <h2 className="text-sm font-bold text-on-surface">{label}</h2>
      </div>
      <div className="flex flex-wrap gap-3">
        {options.map((option) => {
          const isSelected = selected.includes(option.id);

          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onToggle(option.id)}
              className="flex items-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold transition-all duration-200 hover:brightness-110"
              style={buildTokenStyle(colors[option.id], isSelected)}
            >
              {option.label}
              {isSelected ? (
                <CheckCircle2 className="h-[18px] w-[18px]" strokeWidth={2.3} />
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

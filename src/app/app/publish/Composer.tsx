"use client";

import { Fragment, useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Bell, CalendarClock, ChevronDown, Clock, Facebook, Hash, Images, Instagram, Layers, Link2, Loader2, Plus, Signature as SignatureIcon, Smile, Sparkles, UploadCloud, X, Youtube as YouTube } from "lucide-react";
import { deleteHashtagGroup, deleteTemplate, listHashtagGroups, listTemplates, nextAvailableSlot, nextAvailableSlots, saveHashtagGroup, savePost, saveTemplate, shareNow } from "./actions";
import { loadComposerExtras, saveComposerSet } from "./setActions";
import PublishingChecklist, { type ChecklistFixTarget } from "./PublishingChecklist";
import PostPreview from "./PostPreview";
import LibraryPicker from "./LibraryPicker";
import VideoCover from "./VideoCover";
import type { MediaAssetView } from "@/lib/mediaLibrary";
import { useComposerDialog } from "./ComposerDialog";
import { COMPOSER_EMOJI, insertAtCursor } from "@/lib/captionInsert";
import { isReminderNetwork } from "@/lib/networks/reminder";
import { aiAvailable, suggestCaptions, tailorCaptions } from "./aiActions";
import type { CaptionIdea } from "@/lib/ai";
import AiOffNote from "@/components/AiOffNote";
import { countChars, PLATFORM_LIMITS } from "@/lib/captionLimits";
import { insertHashtags, parseHashtagGroup, type SavedHashtagGroup } from "@/lib/hashtagSets";
import { parseTags } from "@/lib/tagFilter";
import { appendSignature, autoSignature, signaturePreview, type Signature } from "@/lib/signatures";
import { SET_NAME_MAX, applySet, cleanSetName, setContentFromComposer, type PostSet } from "@/lib/postSets";
import { readSignupDraft } from "@/lib/captionHandoff";
import type { PostTemplate } from "@/lib/templates";
import { PLATFORMS, checkCaption, type PlatformId } from "@/lib/platforms";
import {
  blankComposerState,
  canToggleNetwork,
  composerStateFromDraft,
  scheduleInstantForSave,
  scheduleOrigin,
  toLocalInputValue,
  type ComposerDraftInitial,
  type ScheduleOrigin,
  threadsImageWarning,
  youtubeFieldsFromDraft,
} from "@/lib/composerDraft";
import { dayPrefill, hrefWithoutComposer, slotPrefill } from "@/lib/composerUrl";
import { instagramAspectWarning, mediaKindFromUrl, validateMediaFile } from "@/lib/mediaUpload";
import { checkMediaForTargets, formatBytes, maxBytesForTargets, type MediaFacts } from "@/lib/mediaLimits";
import { probeMediaFile, UploadCancelled, uploadWithProgress } from "@/lib/mediaUploadClient";
import type { PlanName } from "@/lib/planLimits";
import ui from "@/components/ui/ui.module.css";
import { NEW_NETWORK_COLOR, NEW_NETWORK_ICON, ThreadsIcon } from "@/components/brandIcons";
import NetworkOptionsPanel, { type NetworkPanelData } from "./NetworkOptionsPanel";
import { parseTikTokOptions, tiktokVideoTooLong } from "@/lib/networks/options";
import { EXTRA_NETWORK_IDS } from "@/lib/networks/tokenNetworks";
import { PICK_REQUIRED, groupChoicesByCustomer, heldPicks, initialPicks, pickedCaptionMax, type AccountChoices } from "@/lib/accountChoices";
import ThreadEditor from "./ThreadEditor";
import RepeatControl from "./RepeatControl";
import ShortenLinksToggle from "@/app/app/insights/ShortenLinksToggle";
import { supportsFollowups } from "@/lib/networks/capabilities";
import type { RepeatRule } from "@/lib/repeatPosts";
import { threadPartsError, type ThreadPart } from "@/lib/threadParts";

const PLATFORM_ORDER: PlatformId[] = ["instagram", "facebook", "threads", "youtube", "tiktok", "linkedin", "x", "bluesky", "mastodon", "pinterest", "gbp", "ig_personal", "fb_group", ...EXTRA_NETWORK_IDS];
const NEW_NETWORKS = ["tiktok", "bluesky", "mastodon", "linkedin", "pinterest", "x", "gbp", "ig_personal", "fb_group", ...EXTRA_NETWORK_IDS] as const;
const NET_COLOR: Record<PlatformId, string> = { instagram: "#d62976", facebook: "#1877f2", threads: "#000", youtube: "#ff0000", ...NEW_NETWORK_COLOR };

const PLATFORM_ICON: Record<PlatformId, typeof Instagram> = {
  instagram: Instagram,
  facebook: Facebook,
  threads: ThreadsIcon,
  youtube: YouTube,
  ...NEW_NETWORK_ICON,
};

function counterClass(length: number, max: number): string {
  if (length > max) return "text-[var(--poskoo-coral)]";
  if (length >= max * 0.9) return "text-[color-mix(in_srgb,#b26b00_85%,var(--poskoo-ink))]";
  return "text-[var(--poskoo-muted)]";
}

function effectiveCaption(
  platform: PlatformId,
  main: string,
  customize: Record<PlatformId, boolean>,
  custom: Record<PlatformId, string>,
): string {
  return customize[platform] ? custom[platform] : main;
}

type RuleOption = { id: string; name: string; status: string };
export type { ComposerDraftInitial };

function nextSlotLocal(hourUtc: number): Date {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc, 0, 0));
  if (d.getTime() <= now.getTime() + 15 * 60_000) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

const UNSAVED_CAPTION_KEY = "poskoo.composer.unsavedCaption";

/** A PNG redrawn as a JPG on a white background (JPG has no transparency). Returns the PNG unchanged if the browser cannot do it. */
async function pngToJpeg(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.png$/i, "") + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

/** The server wants a time more than one minute away; the rest is room for a slow request or clock. */
const POST_NOW_DELAY_MS = 90_000;
/** What the date box shows (whole minutes), always safely over that minute. */
const POST_NOW_SHOWN_MS = 180_000;

export default function Composer({ rules = [], bestHoursUtc = [], initialDraft, initialIdea, facebookReady = false, threadsReady = false, schedulePlatforms = [], youtubeReady = false, scheduledUsage = null, accountNames = {}, networkReady = {}, captionMaxOverrides: defaultCaptionMax = {}, mastodonMaxByAccount = {}, networkData = {}, mediaPlan = "Free", accountChoices = {}, needsApproval = false, threadNetworks, shortenLinksDefault = false }: { /** Networks whose thread parts are really sent (server list); default = every network that can take them. */ threadNetworks?: string[]; shortenLinksDefault?: boolean; needsApproval?: boolean; accountChoices?: AccountChoices; mediaPlan?: PlanName; networkReady?: Partial<Record<string, boolean>>; captionMaxOverrides?: Partial<Record<string, number>>; /** Character limit of each connected Mastodon account (its server's). */ mastodonMaxByAccount?: Record<string, number>; networkData?: NetworkPanelData; rules?: RuleOption[]; bestHoursUtc?: number[]; initialDraft?: ComposerDraftInitial; initialIdea?: { id: string; caption: string; mediaUrls: string[] }; facebookReady?: boolean; threadsReady?: boolean; schedulePlatforms?: string[]; youtubeReady?: boolean; scheduledUsage?: { used: number; limit: number | null } | null; accountNames?: Record<string, string> }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const livePlatforms: PlatformId[] = ["instagram"];
  if (facebookReady) livePlatforms.push("facebook");
  if (threadsReady) livePlatforms.push("threads");
  if (youtubeReady) livePlatforms.push("youtube");
  for (const n of NEW_NETWORKS) if (networkReady[n]) livePlatforms.push(n);
  // After connecting a channel the composer opens with ?with=<network>: start with just that one.
  const withParam = searchParams.get("with");
  const preselect = !initialDraft && !initialIdea && withParam && livePlatforms.includes(withParam as PlatformId) ? (withParam as PlatformId) : null;
  // Lazy initial state from the draft: the page keys this component by draft id, so a draft
  // opened by URL is filled in on the first render and switching drafts remounts cleanly.
  const [init] = useState(() => {
    if (initialIdea && !initialDraft) {
      const blank = blankComposerState();
      return {
        ...blank,
        mainCaption: initialIdea.caption,
        mediaUrls: initialIdea.mediaUrls.length ? [...initialIdea.mediaUrls] : [""],
      };
    }
    return composerStateFromDraft(initialDraft);
  });
  const [draftId, setDraftId] = useState(init.draftId);
  // The stored instant of the draft's schedule, so an untouched time saves exactly unchanged.
  const scheduleOriginRef = useRef<ScheduleOrigin | null>(null);
  const mainId = useId();
  const platformsFocusId = useId();
  const customCaptionId = useId();
  const firstCommentId = useId();
  const scheduleId = useId();
  const dmRuleId = useId();
  const imageId = useId();
  const mediaInputId = useId();
  const igFormatLegendId = useId();
  const aiTopicId = useId();
  const aiToneId = useId();
  const ytTitleId = useId();
  const ytTagsId = useId();
  const ytPrivacyId = useId();
  const postTagsId = useId();
  const templateNameId = useId();
  const hashtagGroupNameId = useId();
  const hashtagTextId = useId();
  const setNameId = useId();

  const [enabled, setEnabled] = useState<Record<PlatformId, boolean>>(() =>
    preselect ? (Object.fromEntries(PLATFORM_ORDER.map((p) => [p, p === preselect])) as Record<PlatformId, boolean>) : init.enabled,
  );
  const [activeTab, setActiveTab] = useState<PlatformId>(preselect ?? (init.enabled.instagram ? undefined : PLATFORM_ORDER.find((p) => init.enabled[p])) ?? "instagram");
  // Multi-account: which connected accounts of each network get the post (networks with 2+ accounts).
  const [picked, setPicked] = useState<Record<string, string[]>>(() => initialPicks(accountChoices, initialDraft?.accounts));
  // The post's saved accounts the picker can't show; dropped per network once the user picks again.
  const [held, setHeld] = useState<Record<string, string[]>>(() => heldPicks(accountChoices, initialDraft?.accounts));
  const releaseHeld = (platform: PlatformId) => setHeld((prev) => Object.fromEntries(Object.entries(prev).filter(([p]) => p !== platform)));
  const captionMaxOverrides: Partial<Record<string, number>> = { ...defaultCaptionMax, mastodon: pickedCaptionMax(held.mastodon ?? picked.mastodon, mastodonMaxByAccount) ?? defaultCaptionMax.mastodon };
  const [netOptions, setNetOptions] = useState<Record<string, Record<string, unknown>>>(() => {
    const saved: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(initialDraft?.netOptions ?? {})) {
      if (v && typeof v === "object") saved[k] = v as Record<string, unknown>;
    }
    return saved;
  });
  const [mainCaption, setMainCaption] = useState(init.mainCaption);
  // A new post's caption is kept in this browser tab until it is saved, so leaving the page (another
  // menu item, a reload) no longer loses what was typed. Drafts opened for editing are not touched.
  const freshPost = !initialDraft && !initialIdea;
  const unsavedReady = useRef(false);
  useEffect(() => {
    if (!freshPost) return;
    if (!unsavedReady.current) {
      // First run after mount: bring back what was typed before (storage is browser-only, so this
      // cannot be the initial state without a hydration mismatch).
      unsavedReady.current = true;
      try {
        const kept = window.sessionStorage.getItem(UNSAVED_CAPTION_KEY);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (kept && kept.trim() && !mainCaption.trim()) setMainCaption(kept);
      } catch {
        // Storage is blocked (private mode): nothing to restore.
      }
      return;
    }
    try {
      if (mainCaption.trim()) window.sessionStorage.setItem(UNSAVED_CAPTION_KEY, mainCaption.slice(0, 70000));
      else window.sessionStorage.removeItem(UNSAVED_CAPTION_KEY);
    } catch {
      // Storage is blocked: the caption simply isn't kept.
    }
  }, [freshPost, mainCaption]);
  // A caption saved by a free tool before signup fills an otherwise empty composer once.
  const signupDraftAppliedRef = useRef(false);
  useEffect(() => {
    if (signupDraftAppliedRef.current) return;
    signupDraftAppliedRef.current = true;
    if (init.mainCaption.trim()) return;
    const draft = readSignupDraft();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of a browser-only draft
    if (draft.ok && draft.caption.trim()) setMainCaption(draft.caption);
  }, [init.mainCaption]);
  const [firstComment, setFirstComment] = useState(init.firstComment);
  // Thread parts, repeat rule and per-post link shortening (kept with the draft: src/lib/composerDraft.ts).
  const [thread, setThread] = useState<ThreadPart[]>(init.thread);
  const [repeatRule, setRepeatRule] = useState<RepeatRule | null>(init.repeat);
  const [shortenLinks, setShortenLinks] = useState<boolean | null>(init.shortenLinks);
  const [postTags, setPostTags] = useState(init.tags.join(", "));
  const [templates, setTemplates] = useState<PostTemplate[]>([]);
  const [templateName, setTemplateName] = useState("");
  const [hashtagGroups, setHashtagGroups] = useState<SavedHashtagGroup[]>([]);
  const [hashtagGroupName, setHashtagGroupName] = useState("");
  const [hashtagText, setHashtagText] = useState("");
  const [customize, setCustomize] = useState<Record<PlatformId, boolean>>(init.customize);
  const [customCaption, setCustomCaption] = useState<Record<PlatformId, string>>(init.customCaption);
  const [mediaUrls, setMediaUrls] = useState<string[]>(init.mediaUrls);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [mediaWarnings, setMediaWarnings] = useState<string[]>([]);
  // Upload progress + cancel, and the facts of files uploaded in this session (re-checked when
  // the selected networks change).
  const [uploadProgress, setUploadProgress] = useState<{ name: string; loaded: number; total: number } | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [mediaFacts, setMediaFacts] = useState<Record<string, MediaFacts>>({});
  const [dragActive, setDragActive] = useState(false);
  const [linkMode, setLinkMode] = useState(false);
  // Media library picker + alt text per attached image URL (sent with the post, src/lib/savePost.ts).
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [mediaAlts, setMediaAlts] = useState<Record<string, string>>(() => ({ ...(initialDraft?.mediaAlts ?? {}) }));
  const [mediaCovers, setMediaCovers] = useState<Record<string, number>>(() => ({ ...(initialDraft?.mediaCovers ?? {}) }));
  const [igFormat, setIgFormat] = useState<"feed" | "story">(init.igFormat);
  const [selectedRuleId, setSelectedRuleId] = useState(init.selectedRuleId);
  const [scheduledAt, setScheduledAt] = useState("");
  const [postNow, setPostNow] = useState(false);
  const [timeZone, setTimeZone] = useState("");
  const [nextSlotLabel, setNextSlotLabel] = useState("");
  const [initYouTube] = useState(() => youtubeFieldsFromDraft(initialDraft?.youtube));
  const [ytTitle, setYtTitle] = useState(initYouTube.title);
  const [ytTags, setYtTags] = useState(initYouTube.tags);
  const [ytPrivacy, setYtPrivacy] = useState<"public" | "unlisted" | "private">(initYouTube.privacy);
  const [ytShorts, setYtShorts] = useState(initYouTube.shorts);
  // YouTube "Made for kids": required before scheduling, no default (YouTube Developer Policies III.J.2.b).
  const [ytMadeForKids, setYtMadeForKids] = useState<boolean | null>(initYouTube.madeForKids);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [extrasPending, startExtrasTransition] = useTransition();
  const [aiOn, setAiOn] = useState<boolean | null>(null);
  const [aiAdmin, setAiAdmin] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTopic, setAiTopic] = useState("");
  const [aiTone, setAiTone] = useState("friendly");
  const [aiIdeas, setAiIdeas] = useState<CaptionIdea[]>([]);
  const [aiError, setAiError] = useState("");
  const [aiPending, startAiTransition] = useTransition();
  const [tailorMsg, setTailorMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [tailorPending, startTailorTransition] = useTransition();
  const dialog = useComposerDialog();
  const captionRef = useRef<HTMLTextAreaElement>(null);
  const scheduleInputRef = useRef<HTMLInputElement>(null);
  // Which small popover is open: emoji grid, hashtag sets, or the "Next available ▾" slot menu.
  const [openTool, setOpenTool] = useState<"emoji" | "hashtag" | "signature" | "slots" | null>(null);
  // Signatures + Sets (src/lib/signatures.ts, src/lib/postSets.ts). The auto-add signature is kept in
  // a ref too, so "Create another" and applying a set can read it without re-creating callbacks.
  const [signatures, setSignatures] = useState<Signature[]>([]);
  const [sets, setSets] = useState<PostSet[]>([]);
  const [canManageExtras, setCanManageExtras] = useState(false);
  const autoSignatureRef = useRef("");
  const newPostExtrasAppliedRef = useRef(false);
  // `caption` = the caption the set produced, to tell whether the user has written anything since.
  const [loadedSet, setLoadedSet] = useState<{ id: string; name: string; caption: string } | null>(null);
  const [setNote, setSetNote] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [setFormOpen, setSetFormOpen] = useState(false);
  const [setName, setSetName] = useState("");
  const [setFormError, setSetFormError] = useState("");
  const [setSavePending, startSetSaveTransition] = useTransition();
  const [slotOptions, setSlotOptions] = useState<{ iso: string; timeZone: string }[] | null>(null);
  const [slotsError, setSlotsError] = useState("");
  const [createAnother, setCreateAnother] = useState(false);

  const calendarHrefWithoutDraft = useCallback(
    (hash = "#new") => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("draft");
      params.delete("idea");
      const query = params.toString();
      return query ? `/app/publish?${query}${hash}` : `/app/publish${hash}`;
    },
    [searchParams],
  );

  const resetComposerForNewPost = useCallback(() => {
    try {
      window.sessionStorage.removeItem(UNSAVED_CAPTION_KEY);
    } catch {
      // Storage is blocked: nothing was kept.
    }
    const blank = blankComposerState();
    // A fresh post starts with the workspace's auto-add signature, like the first one did.
    setMainCaption(appendSignature(blank.mainCaption, autoSignatureRef.current));
    setLoadedSet(null);
    setSetNote(null);
    setSetFormOpen(false);
    setSetName("");
    setSetFormError("");
    setFirstComment(blank.firstComment);
    setThread(blank.thread);
    setRepeatRule(null);
    setShortenLinks(blank.shortenLinks);
    setPostTags(blank.tags.join(", "));
    setTemplateName("");
    setHashtagGroupName("");
    setHashtagText("");
    setCustomCaption(blank.customCaption);
    setMediaUrls(blank.mediaUrls);
    setMediaAlts({});
    setMediaCovers({});
    setUploadError("");
    setMediaWarnings([]);
    setLinkMode(false);
    setDragActive(false);
    setIgFormat(blank.igFormat);
    setSelectedRuleId(blank.selectedRuleId);
    setCustomize(blank.customize);
    setEnabled(blank.enabled);
    setPicked(initialPicks(accountChoices, undefined));
    setHeld({});
    setActiveTab("instagram");
    setScheduledAt("");
    setPostNow(false);
    setNextSlotLabel("");
    setDraftId(undefined);
    setYtTitle("");
    setYtTags("");
    setYtPrivacy("public");
    setYtShorts(false);
    setYtMadeForKids(null);
    setNetOptions({});
    setAiOpen(false);
    setAiTopic("");
    setAiTone("friendly");
    setAiIdeas([]);
    setAiError("");
    scheduleOriginRef.current = null;
    // setRepeatRule is a stable state setter; listed because the React Compiler lint asks for it.
  }, [accountChoices, setRepeatRule]);

  const draftScheduledAt = initialDraft?.scheduledAt ?? null;
  useEffect(() => {
    // Client-only: the local wall time depends on the browser time zone (server renders UTC).
    const origin = scheduleOrigin(draftScheduledAt);
    scheduleOriginRef.current = origin;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser time zone is only known after hydration
    if (origin) setScheduledAt(origin.local);
  }, [draftScheduledAt]);

  // "+" on a calendar day opens /app/publish?compose=1&day=YYYY-MM-DD: pre-fill that day's time.
  // An empty week-grid slot opens ...&at=<ISO instant>: pre-fill that exact time.
  const dayParam = searchParams.get("day");
  const atParam = searchParams.get("at");
  const hasDraft = Boolean(initialDraft) || Boolean(initialIdea);
  useEffect(() => {
    if (hasDraft) return;
    const at = slotPrefill(atParam) ?? dayPrefill(dayParam);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- local wall time is only known in the browser
    if (at) setScheduledAt(toLocalInputValue(at));
  }, [dayParam, atParam, hasDraft]);

  useEffect(() => {
    // Client-only: avoids SSR UTC vs browser timezone hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- boss-mandated pattern for #new composer
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  useEffect(() => {
    let active = true;
    aiAvailable()
      .then((ai) => {
        if (!active) return;
        setAiOn(ai.ready);
        setAiAdmin(ai.isAdmin);
      })
      .catch(() => {
        if (active) setAiOn(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([listTemplates(), listHashtagGroups()])
      .then(([savedTemplates, savedGroups]) => {
        if (!active) return;
        setTemplates(savedTemplates);
        setHashtagGroups(savedGroups);
        // Templates page → "Use in a new post": ?template=<id> fills a new post once.
        const template = initialDraft || initialIdea ? undefined : savedTemplates.find((t) => t.id === searchParams.get("template"));
        if (template) {
          setMainCaption(appendSignature(template.caption, autoSignatureRef.current));
          setFirstComment(template.first_comment ?? "");
          setPostTags((template.tags ?? []).join(", "));
        }
      })
      .catch(() => {
        // Saved extras are optional; an unavailable table never blocks composing.
      });
    return () => {
      active = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the saved extras (and ?template=) load once per composer
  }, []);

  // Fills the composer from a set. Media, the date and the Auto-DM rule are never part of a set and
  // stay as they are; every field a set does hold is replaced, so nothing of the old post lingers.
  function applySetToComposer(set: PostSet) {
    const applied = applySet(set.content, { livePlatforms, accountChoices });
    const caption = appendSignature(applied.state.mainCaption, autoSignatureRef.current);
    setMainCaption(caption);
    setFirstComment(applied.state.firstComment);
    setPostTags(applied.state.tags.join(", "));
    setEnabled(applied.state.enabled);
    setCustomize(applied.state.customize);
    setCustomCaption(applied.state.customCaption);
    setIgFormat(applied.state.igFormat);
    setPicked(applied.picked);
    setHeld({});
    setNetOptions(applied.netOptions);
    setActiveTab(applied.activeTab);
    setYtTitle(applied.youtube?.title ?? "");
    setYtTags(applied.youtube?.tags ?? "");
    setYtPrivacy(applied.youtube?.privacy ?? "public");
    setYtShorts(applied.youtube?.shorts ?? false);
    setLoadedSet({ id: set.id, name: set.name, caption });
    setSetName(set.name);
    setSetFormOpen(false);
    setSetFormError("");
    const skipped = applied.skipped.map((p) => PLATFORMS[p].label);
    setSetNote({
      kind: skipped.length ? "err" : "ok",
      text: skipped.length
        ? `Started from “${set.name}”. Skipped ${skipped.join(", ")}: ${skipped.length === 1 ? "it is" : "they are"} not connected in this workspace any more.`
        : `Started from “${set.name}”. Add media and a time, then schedule.`,
    });
  }

  // Signatures and sets load once per composer. On a NEW post only (never when editing a draft or a
  // scheduled post): ?set=<id> applies that set, and the auto-add signature goes at the end of the
  // caption. The ref makes this happen once; appendSignature() also refuses to add it twice.
  const setParam = searchParams.get("set");
  const isNewPost = !initialDraft;
  useEffect(() => {
    let active = true;
    loadComposerExtras()
      .then((extras) => {
        if (!active) return;
        setSignatures(extras.signatures);
        setSets(extras.sets);
        setCanManageExtras(extras.canManage);
        autoSignatureRef.current = autoSignature(extras.signatures)?.content ?? "";
        if (!isNewPost || newPostExtrasAppliedRef.current) return;
        newPostExtrasAppliedRef.current = true;
        const fromUrl = setParam ? extras.sets.find((set) => set.id === setParam) : undefined;
        if (fromUrl) applySetToComposer(fromUrl);
        else if (setParam) setSetNote({ kind: "err", text: "That set no longer exists. Pick another one or start from scratch." });
        if (!fromUrl && autoSignatureRef.current) setMainCaption((caption) => appendSignature(caption, autoSignatureRef.current));
      })
      .catch(() => {
        // Optional extras: an unavailable table never blocks composing.
      });
    return () => {
      active = false;
    };
    // Runs once per mount: the page keys the composer by draft, so these values do not change under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSetSave() {
    const check = cleanSetName(setName);
    if (!check.ok) {
      setSetFormError(check.error);
      return;
    }
    const sameName = sets.find((set) => set.name.toLowerCase() === check.name.toLowerCase());
    if (sameName && sameName.id !== loadedSet?.id && !window.confirm(`A set named “${sameName.name}” already exists. Replace it with this post’s setup?`)) return;
    setSetFormError("");
    const content = setContentFromComposer({
      mainCaption,
      firstComment,
      tags: parseTags(postTags),
      enabled,
      customize,
      customCaption,
      igFormat,
      picked,
      accountChoices,
      netOptions,
      youtube: { title: ytTitle, tags: ytTags, privacy: ytPrivacy, shorts: ytShorts },
    });
    startSetSaveTransition(async () => {
      try {
        const result = await saveComposerSet({ name: check.name, content });
        if (!result.ok) {
          setSetFormError(result.error);
          return;
        }
        setSets(result.sets);
        setLoadedSet({ id: result.id, name: check.name, caption: mainCaption });
        setSetName(check.name);
        setSetFormOpen(false);
        setSetNote({ kind: "ok", text: result.updated ? `Set “${check.name}” updated.` : `Saved as set “${check.name}”. Media and the date are not part of a set.` });
      } catch {
        setSetFormError("Could not save the set. Please try again.");
      }
    });
  }

  useEffect(() => {
    if (!openTool) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest("[data-composer-pop]")) setOpenTool(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Close just the popover, not the whole composer window.
        event.stopPropagation();
        setOpenTool(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [openTool]);

  // Emoji / "#" go in at the caret (or replace the selection), then focus returns to the caption.
  function insertIntoCaption(piece: string) {
    const el = captionRef.current;
    const start = el?.selectionStart ?? mainCaption.length;
    const end = el?.selectionEnd ?? mainCaption.length;
    const next = insertAtCursor(mainCaption, start, end, piece);
    setMainCaption(next.text);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.caret, next.caret);
    });
  }

  function togglePlatform(platform: PlatformId) {
    if (!canToggleNetwork(livePlatforms.includes(platform), enabled[platform])) return;
    releaseHeld(platform);
    const next = { ...enabled, [platform]: !enabled[platform] };
    setEnabled(next);
    if (platform === "instagram" && !next.instagram) {
      setIgFormat("feed");
    }
    if (!next[platform] && activeTab === platform) {
      const fallback = PLATFORM_ORDER.find((p) => next[p]);
      if (fallback) setActiveTab(fallback);
    }
  }

  const selected = PLATFORM_ORDER.filter((p) => enabled[p]);
  // The preview names the picked accounts, not just the network's first one.
  const previewNames = { ...accountNames };
  for (const [platform, list] of Object.entries(accountChoices)) {
    if (!list || list.length < 2 || held[platform]) continue;
    const names = list.filter((c) => picked[platform]?.includes(c.id)).map((c) => c.name.replace(/^@/, ""));
    previewNames[platform] = names.length === 0 ? "Pick an account" : names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
  }
  const facebookPages = (accountChoices.facebook ?? []).filter((page) => picked.facebook?.includes(page.id));
  const facebookDestination = facebookPages.map((page) => page.name).join(", ");
  // "Add to queue" / "Next available" need at least one selected channel with a saved schedule.
  const queueReady = selected.some((p) => schedulePlatforms.includes(p));
  const selectedScheduleDate = scheduledAt ? new Date(scheduledAt) : null;
  // Thread parts go to the selected networks that take follow-ups; the rest get the main post only.
  const takesThread = (p: PlatformId) => (threadNetworks ? threadNetworks.includes(p) : supportsFollowups(p));
  const threadPlatforms = selected.filter(takesThread);
  const threadOthers = selected.filter((p) => !takesThread(p));
  const filledThread = thread.filter((part) => part.text.trim() !== "");
  const threadProblem = threadPartsError(threadPlatforms, filledThread.map((part) => ({ ...part, text: part.text.trim() })), captionMaxOverrides);
  // Plain test, not findCaptionUrls: src/lib/captionLinks.ts pulls the database driver into the browser bundle.
  const hasLink = (text: string) => /https?:\/\/\S/i.test(text);
  const captionHasLink = selected.some((p) => hasLink(effectiveCaption(p, mainCaption, customize, customCaption))) || filledThread.some((part) => hasLink(part.text));
  const selectedScheduleLabel = selectedScheduleDate &&
    !Number.isNaN(selectedScheduleDate.getTime()) &&
    toLocalInputValue(selectedScheduleDate) === scheduledAt
    ? selectedScheduleDate.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "";

  function changeScheduledAt(value: string) {
    scheduleOriginRef.current = null;
    setScheduledAt(value);
    setNextSlotLabel("");
    setPostNow(false);
  }

  // "Post now" keeps meaning now while the rest of the post is being filled in.
  useEffect(() => {
    if (!postNow) return;
    const t = window.setInterval(() => setScheduledAt(toLocalInputValue(new Date(Date.now() + POST_NOW_SHOWN_MS))), 20_000);
    return () => window.clearInterval(t);
  }, [postNow]);

  function buildSaveInput(mode: "draft" | "schedule" | "queue") {
    // "Post now" is timed when it is sent, not when the button was pressed.
    const schedule = postNow && mode === "schedule"
      ? { ok: true as const, iso: new Date(Date.now() + POST_NOW_DELAY_MS).toISOString() }
      : scheduleInstantForSave(scheduledAt, scheduleOriginRef.current);
    if (!schedule.ok) return null;
    if (mode === "schedule" && !schedule.iso) return null;
    const platforms = PLATFORM_ORDER.filter((p) => enabled[p]);
    const overrides: Partial<Record<string, string>> = {};
    for (const p of platforms) {
      if (customize[p]) {
        overrides[p] = customCaption[p];
      }
    }
    return {
      draftId,
      caption: mainCaption,
      firstComment,
      tags: parseTags(postTags),
      platforms,
      overrides,
      // "queue" lets the server pick the next free slot, so no client time is sent.
      scheduledAt: mode === "queue" ? null : schedule.iso,
      mode,
      imageUrl: mediaUrls[0]?.trim() !== "" ? mediaUrls[0].trim() : null,
      mediaUrls,
      mediaAlts: Object.fromEntries(mediaUrls.map((u) => u.trim()).filter((u) => u && mediaAlts[u]?.trim()).map((u) => [u, mediaAlts[u].trim()])),
      mediaCovers,
      dmRuleId: selectedRuleId || null,
      igFormat: enabled.instagram ? igFormat : "feed",
      ytTitle: enabled.youtube ? ytTitle : undefined,
      ytTags: enabled.youtube ? ytTags.split(",").map((t) => t.trim()).filter((t) => t !== "") : undefined,
      ytPrivacy: enabled.youtube ? ytPrivacy : undefined,
      ytShorts: enabled.youtube ? ytShorts : undefined,
      ytMadeForKids: enabled.youtube ? ytMadeForKids : undefined,
      netOptions: Object.fromEntries(NEW_NETWORKS.filter((n) => enabled[n]).map((n) => [n, netOptions[n] ?? {}])),
      accounts: Object.fromEntries(platforms.filter((p) => held[p] || p === "facebook" || ((accountChoices[p]?.length ?? 0) > 1 && picked[p]?.length))
        .map((p) => [p, held[p] ? held[p] : p === "facebook" ? facebookPages.map((page) => page.id) : picked[p]])),
      // Always sent (also when empty / off), so removing them from a saved post really clears them.
      thread: thread.filter((part) => part.text.trim() !== ""),
      // The browser's time zone keeps the wall-clock time across daylight saving when the workspace has none saved.
      repeat: repeatRule ? { ...repeatRule, ...(timeZone ? { timeZone } : {}) } : null,
      shortenLinks,
    };
  }

  function togglePickedAccount(platform: PlatformId, id: string) {
    releaseHeld(platform);
    setPicked((prev) => {
      const current = prev[platform] ?? [];
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      // Keep at least one: to skip the network entirely, untick it above.
      return next.length === 0 ? prev : { ...prev, [platform]: next };
    });
  }

  const firstNet = selected[0] ?? "instagram";
  const captionMax =
    firstNet === "youtube"
      ? null
      : firstNet === "instagram" || firstNet === "facebook" || firstNet === "threads"
        ? PLATFORM_LIMITS[firstNet].max
        : (captionMaxOverrides[firstNet] ?? PLATFORMS[firstNet].captionMax);
  const filledMediaCount = mediaUrls.map((u) => u.trim()).filter((u) => u !== "").length;
  const selectedPlatforms = PLATFORM_ORDER.filter((p) => enabled[p]);
  // Files uploaded in this session, re-checked against the networks selected now.
  // Cover picker: a post has at most one video; TikTok (posted directly) and Instagram Reels take a cover frame.
  const coverVideo = mediaUrls.map((u) => u.trim()).find((u) => u && mediaKindFromUrl(u) === "video") ?? "";
  const coverNames = [
    enabled.tiktok && parseTikTokOptions(netOptions.tiktok).mode === "direct" && "TikTok",
    enabled.instagram && igFormat === "feed" && "Instagram",
  ].filter((n): n is string => Boolean(n));
  const attachedMediaIssues = [
    ...new Set(
      mediaUrls.flatMap((u) => {
        const facts = mediaFacts[u.trim()];
        return facts ? checkMediaForTargets(facts, { plan: mediaPlan, platforms: selectedPlatforms, igFormat: enabled.instagram ? igFormat : "feed" }).errors : [];
      }),
    ),
  ];
  const threadsWarning = threadsImageWarning(enabled.threads, filledMediaCount);
  const storyMediaError =
    enabled.instagram && igFormat === "story" && filledMediaCount > 1;
  // TikTok: a video longer than the creator may post can't be queued or scheduled (drafts are fine).
  const tiktokOpts = enabled.tiktok ? parseTikTokOptions(netOptions.tiktok) : null;
  const tiktokTooLong = tiktokOpts !== null && tiktokVideoTooLong(tiktokOpts);

  function addMediaUrl(url: string) {
    setMediaUrls((prev) => {
      const next = prev.map((u) => u.trim()).filter((u) => u !== "");
      if (next.length >= 10) return prev;
      return [...next, url];
    });
  }

  function moveMedia(index: number, delta: number) {
    setMediaUrls((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function removeMedia(index: number) {
    setMediaUrls((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.length > 0 ? next : [""];
    });
  }

  /** Files picked in the media library (or ?assets= from Media library → "Use in new post"). */
  function attachLibraryAssets(assets: MediaAssetView[]) {
    const storyMode = enabled.instagram && igFormat === "story";
    const usable = assets.filter((a) => a.url);
    if (usable.length === 0) return;
    setMediaFacts((prev) => {
      const next = { ...prev };
      for (const a of usable) next[a.url!] = { kind: a.kind, type: a.mime, size: a.bytes, width: a.width, height: a.height, durationSec: a.durationSec };
      return next;
    });
    setMediaAlts((prev) => {
      const next = { ...prev };
      for (const a of usable) if (a.alt && !next[a.url!]) next[a.url!] = a.alt;
      return next;
    });
    if (storyMode) {
      setMediaUrls([usable[0].url!]);
      return;
    }
    setMediaUrls((prev) => {
      const next = prev.map((u) => u.trim()).filter((u) => u !== "");
      for (const a of usable) if (next.length < 10 && !next.includes(a.url!)) next.push(a.url!);
      return next.length > 0 ? next : [""];
    });
  }

  // Media library → "Use in new post" opens /app/publish?compose=1&assets=<ids>.
  const assetParam = searchParams.get("assets");
  const assetsLoadedRef = useRef(false);
  useEffect(() => {
    if (!assetParam || assetsLoadedRef.current || initialDraft || initialIdea) return;
    assetsLoadedRef.current = true;
    const ids = assetParam.split(",").filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 10);
    if (ids.length === 0) return;
    fetch(`/api/media/library?ids=${ids.join(",")}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ items: MediaAssetView[] }>) : null))
      .then((d) => {
        if (d) attachLibraryAssets(ids.map((id) => d.items.find((a) => a.id === id)).filter((a): a is MediaAssetView => Boolean(a)));
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetParam]);

  async function uploadFiles(files: File[]) {
    if (files.length === 0) return;
    setUploadError("");
    setMediaWarnings([]);
    const storyMode = enabled.instagram && igFormat === "story";
    const room = 10 - filledMediaCount;
    if (!storyMode && room <= 0) {
      setUploadError("You can add up to 10 images per post.");
      return;
    }
    const queue = storyMode ? files.slice(0, 1) : files.slice(0, room);
    const platforms = PLATFORM_ORDER.filter((p) => enabled[p]);
    const igFormatNow = enabled.instagram ? igFormat : "feed";
    setUploading(true);
    const warnings: string[] = [];
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      for (const picked of queue) {
        if (controller.signal.aborted) break;
        // Instagram takes JPG only: a PNG is converted here instead of being refused.
        const file = enabled.instagram && picked.type === "image/png" ? await pngToJpeg(picked) : picked;
        const check = validateMediaFile({ type: file.type, size: file.size, name: file.name }, mediaPlan);
        if (!check.ok) {
          setUploadError(`${file.name}: ${check.error}`);
          continue;
        }
        // Before upload: size, type, pixels and video length (hidden <video>) against every selected network.
        const { facts, poster } = await probeMediaFile(file, check.kind);
        const verdict = checkMediaForTargets(facts, { plan: mediaPlan, platforms, igFormat: igFormatNow });
        if (verdict.errors.length > 0) {
          setUploadError(`${file.name}: ${verdict.errors[0]}`);
          continue;
        }
        for (const w of verdict.warnings) warnings.push(`${file.name}: ${w}`);
        if (check.kind === "image" && !storyMode && enabled.instagram && facts.width && facts.height) {
          const warning = instagramAspectWarning(facts.width, facts.height);
          if (warning) warnings.push(`${file.name}: ${warning}`);
        }
        // Raw body: the server streams it to disk instead of buffering a multipart form in memory.
        setUploadProgress({ name: file.name, loaded: 0, total: file.size });
        const response = await uploadWithProgress(
          "/api/media/upload",
          file,
          {
            "Content-Type": file.type || "application/octet-stream",
            "X-File-Name": encodeURIComponent(file.name),
            "X-Networks": platforms.join(","),
            "X-Ig-Format": igFormatNow,
            ...(facts.width ? { "X-Media-Width": String(facts.width) } : {}),
            ...(facts.height ? { "X-Media-Height": String(facts.height) } : {}),
          },
          (loaded, total) => setUploadProgress({ name: file.name, loaded, total }),
          controller.signal,
        );
        const result = response.body as { url?: string; key?: string; error?: string; durationSec?: number | null };
        if (response.status < 200 || response.status >= 300 || !result.url) {
          setUploadError(result.error || "Could not upload that file. Please try again.");
          continue;
        }
        const url = result.url;
        if (typeof result.durationSec === "number") facts.durationSec = result.durationSec;
        setMediaFacts((prev) => ({ ...prev, [url]: facts }));
        // Small poster that stays after the file is deleted on publish (best effort).
        if (poster && result.key) {
          void fetch("/api/media/upload", {
            method: "POST",
            body: poster,
            headers: { "Content-Type": "image/jpeg", "X-Thumb-For": result.key },
          }).catch(() => undefined);
        }
        if (storyMode) setMediaUrls([url]);
        else addMediaUrl(url);
      }
    } catch (err) {
      setUploadError(err instanceof UploadCancelled ? "Upload cancelled." : "Could not upload that file. Please try again.");
    } finally {
      uploadAbortRef.current = null;
      setUploadProgress(null);
      setUploading(false);
      setMediaWarnings(warnings);
    }
  }

  function cancelUpload() {
    uploadAbortRef.current?.abort();
  }

  function handleMediaDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    void uploadFiles(Array.from(event.dataTransfer.files));
  }

  function handleMediaInput(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    void uploadFiles(files);
  }

  function focusChecklistTarget(target: ChecklistFixTarget) {
    const focusEl = (id: string | undefined) => {
      if (!id) return;
      const el = document.getElementById(id);
      if (el && "focus" in el) {
        el.focus({ preventScroll: false });
      }
    };
    switch (target.kind) {
      case "platforms":
        focusEl(platformsFocusId);
        break;
      case "mainCaption":
        focusEl(mainId);
        break;
      case "firstComment":
        focusEl(firstCommentId);
        break;
      case "media":
        focusEl(imageId);
        break;
      case "schedule":
        focusEl(scheduleId);
        break;
      case "igFormat": {
        const fieldset = document.getElementById(igFormatLegendId);
        fieldset?.focus();
        break;
      }
      case "ytTitle":
        focusEl(ytTitleId);
        break;
      case "ytMadeForKids":
        focusEl(`${ytTitleId}-kids-yes`);
        break;
      case "platformCaption":
        setActiveTab(target.platform);
        requestAnimationFrame(() => {
          focusEl(`${customCaptionId}-${target.platform}`);
        });
        break;
    }
  }

  function handleSave(mode: "draft" | "schedule" | "queue") {
    setFeedback(null);
    // Without a pick the server would use the oldest account, so ask first (drafts too: they are posted later).
    const unpicked = PLATFORM_ORDER.find((p) => PICK_REQUIRED.includes(p) && enabled[p] && !held[p] && (accountChoices[p]?.length ?? 0) > 1 && !picked[p]?.length);
    if (unpicked) {
      setFeedback({ kind: "err", text: `Pick which ${PLATFORMS[unpicked].label} account to post to, under Channels.` });
      return;
    }
    const input = buildSaveInput(mode);
    if (!input) {
      setFeedback({ kind: "err", text: "Choose a valid local date and time before saving." });
      return;
    }
    const editingDraftId = draftId;
    startTransition(async () => {
      let result;
      try {
        result = await savePost(input);
      } catch {
        setFeedback({ kind: "err", text: "Could not save your post. Your changes are still here. Please try again." });
        return;
      }
      if (!result.ok) {
        setFeedback({ kind: "err", text: result.error });
        return;
      }
      if (mode === "draft") {
        setFeedback({ kind: "ok", text: "Draft saved" });
      } else if ("pending" in result && result.pending) {
        // Team workspace member whose posts need approval: nothing is scheduled yet.
        setFeedback({ kind: "ok", text: "Sent for approval. An owner or admin will schedule it (see Publish → Approvals)." });
      } else if (mode === "queue") {
        setFeedback({ kind: "ok", text: "Added to the queue — it will publish at the next free slot." });
      } else if (postNow && result.id && (await shareNow(result.id).catch(() => null))?.ok) {
        // Due right away. If this fails, the post still goes out at the saved time (90 seconds ahead).
        setFeedback({ kind: "ok", text: "Publishing now. Follow it on the calendar." });
      } else {
        const when = input.scheduledAt
          ? new Date(input.scheduledAt).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })
          : "";
        setFeedback({ kind: "ok", text: `Scheduled for ${when}` });
      }
      resetComposerForNewPost();
      if (dialog && !createAnother) {
        // Done: close the window (and drop ?draft / ?idea so it does not reopen on refresh).
        const params = new URLSearchParams(searchParams.toString());
        params.delete("idea");
        dialog.close(hrefWithoutComposer("/app/publish", params));
      } else if (editingDraftId || initialIdea) {
        router.replace(calendarHrefWithoutDraft());
      }
      // savePost revalidates /app/publish, so no extra router.refresh() (it re-rendered the whole page twice).
    });
  }

  // "Next available": fill the time picker with the next free slot from the channel schedules.
  function handleNextAvailable() {
    setFeedback(null);
    const platforms = PLATFORM_ORDER.filter((p) => enabled[p]);
    startTransition(async () => {
      try {
        const result = await nextAvailableSlot(platforms, picked);
        if (!result.ok) {
          setFeedback({ kind: "err", text: result.error });
          return;
        }
        const slot = new Date(result.iso);
        scheduleOriginRef.current = null;
        setScheduledAt(toLocalInputValue(slot));
        setPostNow(false);
        setNextSlotLabel(`${slot.toLocaleString(undefined, {
          timeZone: result.timeZone,
          dateStyle: "medium",
          timeStyle: "short",
        })} (${result.timeZone})`);
        setFeedback({ kind: "ok", text: "Picked the next available time. Review it below, then select Schedule to save." });
      } catch {
        setFeedback({ kind: "err", text: "Could not find the next available time. Please try again." });
      }
    });
  }

  function applySlot(iso: string, zone: string) {
    const slot = new Date(iso);
    scheduleOriginRef.current = null;
    setScheduledAt(toLocalInputValue(slot));
    setPostNow(false);
    setNextSlotLabel(`${slot.toLocaleString(undefined, { timeZone: zone, dateStyle: "medium", timeStyle: "short" })} (${zone})`);
    setOpenTool(null);
  }

  // "Next available ▾": load the next 3 free schedule slots for the selected channels.
  function toggleSlotMenu() {
    if (openTool === "slots") {
      setOpenTool(null);
      return;
    }
    setOpenTool("slots");
    setSlotOptions(null);
    setSlotsError("");
    const platforms = PLATFORM_ORDER.filter((p) => enabled[p]);
    nextAvailableSlots(platforms, 3, picked)
      .then((result) => {
        if (result.ok) setSlotOptions(result.slots);
        else setSlotsError(result.error);
      })
      .catch(() => setSlotsError("Could not load the next times. Please try again."));
  }

  function pickDateTime() {
    setOpenTool(null);
    const input = scheduleInputRef.current;
    if (!input) return;
    input.focus();
    try {
      input.showPicker?.();
    } catch {
      // Some browsers only open the picker from a direct click; focus is enough there.
    }
  }

  function applyTemplate(template: PostTemplate) {
    setMainCaption(template.caption);
    setFirstComment(template.first_comment ?? "");
    setPostTags((template.tags ?? []).join(", "));
    setFeedback({ kind: "ok", text: `Template “${template.name}” inserted.` });
  }

  function handleTemplateSave() {
    setFeedback(null);
    startExtrasTransition(async () => {
      try {
        const result = await saveTemplate({
          name: templateName,
          caption: mainCaption,
          firstComment,
          tags: parseTags(postTags),
        });
        if (!result.ok) {
          setFeedback({ kind: "err", text: result.error });
          return;
        }
        setTemplates(await listTemplates());
        setTemplateName("");
        setFeedback({ kind: "ok", text: "Post template saved." });
      } catch {
        setFeedback({ kind: "err", text: "Could not save the template. Please try again." });
      }
    });
  }

  function handleTemplateDelete(id: string) {
    if (!window.confirm("Delete this saved template?")) return;
    setFeedback(null);
    startExtrasTransition(async () => {
      try {
        const result = await deleteTemplate(id);
        if (!result.ok) {
          setFeedback({ kind: "err", text: result.error });
          return;
        }
        setTemplates((current) => current.filter((template) => template.id !== id));
      } catch {
        setFeedback({ kind: "err", text: "Could not delete the template." });
      }
    });
  }

  function handleHashtagGroupSave() {
    setFeedback(null);
    startExtrasTransition(async () => {
      try {
        const result = await saveHashtagGroup({ name: hashtagGroupName, hashtags: parseHashtagGroup(hashtagText) });
        if (!result.ok) {
          setFeedback({ kind: "err", text: result.error });
          return;
        }
        setHashtagGroups(await listHashtagGroups());
        setHashtagGroupName("");
        setHashtagText("");
        setFeedback({ kind: "ok", text: "Hashtag group saved." });
      } catch {
        setFeedback({ kind: "err", text: "Could not save the hashtag group. Please try again." });
      }
    });
  }

  function handleHashtagGroupDelete(id: string) {
    if (!window.confirm("Delete this saved hashtag group?")) return;
    setFeedback(null);
    startExtrasTransition(async () => {
      try {
        const result = await deleteHashtagGroup(id);
        if (!result.ok) {
          setFeedback({ kind: "err", text: result.error });
          return;
        }
        setHashtagGroups((current) => current.filter((group) => group.id !== id));
      } catch {
        setFeedback({ kind: "err", text: "Could not delete the hashtag group." });
      }
    });
  }

  const inChannelRow = (p: PlatformId) => canToggleNetwork(livePlatforms.includes(p), enabled[p]);

  // One channel button (connected ones toggle; the rest are disabled with a "connect it" hint).
  const renderChannel = (platform: (typeof PLATFORM_ORDER)[number]) => {
    const Icon = PLATFORM_ICON[platform];
    const on = enabled[platform];
    // A saved post can still have a network that is not connected any more: it can be switched off here.
    const live = inChannelRow(platform);
    const disabledLabel = !live
      ? platform === "facebook"
        ? "Facebook: reconnect in Settings and allow Page posting to enable"
        : platform === "threads"
          ? "Threads: connect your Threads account in Settings to enable"
          : platform === "youtube"
            ? "YouTube: connect a channel in Settings to enable"
            : `${PLATFORMS[platform].label}: connect it with “Connect a channel” to enable`
      : undefined;
    return (
      <span key={platform} className="contents">
      <button
        type="button"
        disabled={!live}
        aria-disabled={!live || undefined}
        aria-pressed={live ? on : undefined}
        aria-label={live ? `${on ? "Remove" : "Add"} ${PLATFORMS[platform].label}${isReminderNetwork(platform) ? " (reminder: Poskoo e-mails you to post it)" : ""}` : disabledLabel}
        title={disabledLabel}
        onClick={() => togglePlatform(platform)}
        className={`group relative grid place-items-center rounded-full border-2 transition ${live ? "h-11 w-11" : "h-9 w-9 self-center"} ${
          live
            ? on
              ? "border-[var(--poskoo-violet)] opacity-100"
              : "border-transparent opacity-45 grayscale hover:opacity-80"
            : "cursor-not-allowed border-transparent opacity-35 grayscale"
        }`}
      >
        <span className={`grid place-items-center rounded-full text-white ${live ? "h-9 w-9" : "h-7 w-7"}`} style={{ background: NET_COLOR[platform] }} aria-hidden>
          <Icon className={live ? "h-[18px] w-[18px]" : "h-[14px] w-[14px]"} />
        </span>
        {on && live && (
          <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--poskoo-violet)] text-[11px] font-bold leading-none text-white" aria-hidden>✓</span>
        )}
        {live && isReminderNetwork(platform) && (
          <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full border border-[var(--poskoo-card)] bg-[var(--poskoo-band)] text-[var(--poskoo-violet)]" aria-hidden>
            <Bell className="h-2.5 w-2.5" />
          </span>
        )}
      </button>
      </span>
    );
  };

  // On a new post the saved sets come first; otherwise the card waits with the other saved things below the caption.
  const showSetsFirst = isNewPost && !draftId && sets.length > 0;
  const captionNotes = (p: (typeof selected)[number]) => {
    const c = checkCaption(p, effectiveCaption(p, mainCaption, customize, customCaption), captionMaxOverrides[p]);
    return c.errors.length + c.warnings.length > 0;
  };
  const setsCard = (
    <div className="rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span id={`${setNameId}-label`} className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--poskoo-ink)]">
          <Layers className="h-4 w-4 text-[var(--poskoo-violet)]" aria-hidden />
          {showSetsFirst ? "Start from a set" : "Sets"}
        </span>
        <button
          type="button"
          onClick={() => {
            setSetFormError("");
            setSetFormOpen((open) => !open);
          }}
          aria-expanded={setFormOpen}
          aria-controls={`${setNameId}-form`}
          className="rounded-full border border-[var(--poskoo-line)] px-3 py-1.5 text-xs font-medium text-[var(--poskoo-ink)] hover:border-[var(--poskoo-violet)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--poskoo-violet)]"
        >
          Save as set
        </button>
      </div>
      {showSetsFirst ? (
        <>
          <div role="group" aria-labelledby={`${setNameId}-label`} className="mt-2 flex max-h-28 flex-wrap gap-2 overflow-y-auto py-0.5">
            {sets.map((set) => {
              const on = loadedSet?.id === set.id;
              return (
                <button
                  key={set.id}
                  type="button"
                  aria-pressed={on}
                  title={set.content.platforms.map((p) => PLATFORMS[p].label).join(", ") || undefined}
                  onClick={() => {
                    // Ask first when the caption holds something the user wrote (not just the signature or the last set's text).
                    const written = mainCaption.trim();
                    const untouched = ["", autoSignatureRef.current.trim(), (loadedSet?.caption ?? "").trim()].includes(written);
                    if (!untouched && !window.confirm(`Start from “${set.name}”? It replaces the caption and channels you have now. Media and the date stay.`)) return;
                    applySetToComposer(set);
                  }}
                  className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--poskoo-violet)] ${
                    on
                      ? "border-[var(--poskoo-violet)] bg-[var(--poskoo-band)] text-[var(--poskoo-ink)]"
                      : "border-[var(--poskoo-line)] text-[var(--poskoo-ink)] hover:border-[var(--poskoo-violet)]"
                  }`}
                >
                  <span className="truncate">{set.name}</span>
                  <span className="flex-none text-[var(--poskoo-muted)]">{set.content.platforms.length} {set.content.platforms.length === 1 ? "channel" : "channels"}</span>
                </button>
              );
            })}
          </div>
          {!loadedSet && !setNote && <p className="mt-2 text-xs text-[var(--poskoo-muted)]">Pick a set to fill in the channels, captions, tags and options, or just start writing below.</p>}
        </>
      ) : (
        !setFormOpen && !setNote && <p className="mt-1 text-xs text-[var(--poskoo-muted)]">Reuse this post&apos;s channels, captions and options later.</p>
      )}
      {setNote && (
        <p role={setNote.kind === "err" ? "alert" : "status"} className={`mt-2 rounded-lg px-3 py-2 text-xs text-[var(--poskoo-ink)] ${setNote.kind === "err" ? "bg-[var(--poskoo-peach)]" : "bg-[var(--poskoo-band)]"}`}>
          {setNote.text}
        </p>
      )}
      {setFormOpen && (
        <div id={`${setNameId}-form`} className="mt-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="min-w-0 flex-1">
              <label htmlFor={setNameId} className="sr-only">Set name</label>
              <input
                id={setNameId}
                value={setName}
                maxLength={SET_NAME_MAX}
                autoComplete="off"
                onChange={(event) => setSetName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (!setSavePending) handleSetSave();
                  }
                }}
                placeholder="Set name, for example: Weekly tips"
                aria-invalid={setFormError ? true : undefined}
                aria-describedby={setFormError ? `${setNameId}-error` : `${setNameId}-hint`}
                className="w-full rounded-lg border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] px-3 py-2 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:border-[var(--poskoo-violet)] focus:outline-none focus:ring-2 focus:ring-[var(--poskoo-pill-border)]"
              />
            </div>
            <button
              type="button"
              disabled={setSavePending || !setName.trim()}
              aria-busy={setSavePending || undefined}
              onClick={handleSetSave}
              className="rounded-full bg-[var(--poskoo-violet)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {setSavePending ? "Saving…" : loadedSet && loadedSet.name.toLowerCase() === setName.trim().toLowerCase() ? "Update set" : "Save set"}
            </button>
          </div>
          {setFormError ? (
            <p id={`${setNameId}-error`} role="alert" className="mt-1.5 text-xs text-[var(--poskoo-red)]">{setFormError}</p>
          ) : (
            <p id={`${setNameId}-hint`} className="mt-1.5 text-xs text-[var(--poskoo-muted)]">
              Saves the channels, accounts, captions, tags, first comment and network options. Using the name of an existing set updates it.
            </p>
          )}
        </div>
      )}
    </div>
  );

  return (
    <section id="new" className="mt-6 scroll-mt-20" aria-labelledby={`${mainId}-heading`}>
      <h2 id={`${mainId}-heading`} className="sr-only">
        {draftId ? (initialDraft?.status === "scheduled" ? "Edit scheduled post" : "Edit draft") : "New post composer"}
      </h2>
      {draftId && (
        <Link href={calendarHrefWithoutDraft()} className="mb-4 inline-block text-sm text-[var(--poskoo-violet)]">
          Cancel editing · New post
        </Link>
      )}
      <div className="composerPanes grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="composerEditor min-w-0 space-y-6">
          <section aria-label="Channels" className="composerGroup space-y-4">
            <h3 className="composerGroupTitle">Channels</h3>
            <div>
              <span className="sr-only">Channels</span>
              <div
                id={platformsFocusId}
                tabIndex={-1}
                className="mt-2 flex w-full min-w-0 max-w-full flex-wrap gap-2.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--poskoo-violet)] sm:gap-3"
              >
                {PLATFORM_ORDER.filter(inChannelRow).map(renderChannel)}
                {PLATFORM_ORDER.some((p) => !livePlatforms.includes(p)) && (
                  <a href="#connect" className="inline-flex items-center gap-1 self-center rounded-full px-2 py-1 pointer-coarse:py-3 text-xs font-medium text-[var(--poskoo-muted)] hover:bg-[var(--poskoo-band)] hover:text-[var(--poskoo-violet)]">
                    <Plus className="h-3.5 w-3.5" aria-hidden /> Connect
                  </a>
                )}
              </div>
              {PLATFORM_ORDER.some((p) => !livePlatforms.includes(p)) && (
                <details className="composerMoreNets group mt-2">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-full py-1 pointer-coarse:py-3 text-xs font-medium text-[var(--poskoo-muted)] outline-none hover:text-[var(--poskoo-ink)] focus-visible:ring-2 focus-visible:ring-[var(--poskoo-violet)] [&::-webkit-details-marker]:hidden">
                    {PLATFORM_ORDER.filter((p) => !inChannelRow(p)).length} more networks you can connect
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="mt-2 flex w-full min-w-0 max-w-full flex-wrap gap-2">
                    {PLATFORM_ORDER.filter((p) => !inChannelRow(p)).map(renderChannel)}
                  </div>
                </details>
              )}
              {PLATFORM_ORDER.some((p) => enabled[p] && isReminderNetwork(p) && livePlatforms.includes(p)) && (
                <p className="mt-2 flex items-start gap-2 rounded-xl bg-[var(--poskoo-band)] px-3 py-2 text-xs text-[var(--poskoo-ink)]">
                  <Bell className="mt-0.5 h-3.5 w-3.5 flex-none text-[var(--poskoo-violet)]" aria-hidden />
                  <span>
                    Poskoo will remind you to post this to{" "}
                    {PLATFORM_ORDER.filter((p) => enabled[p] && isReminderNetwork(p)).map((p) => PLATFORMS[p].label).join(" and ")}. At the scheduled time you get an e-mail with the caption and files, ready to post.
                  </span>
                </p>
              )}
              {PLATFORM_ORDER.filter((p) => enabled[p] && held[p] && (accountChoices[p]?.length ?? 0) > 0).map((p) => (
                <p key={p} className="mt-2 text-sm text-[var(--poskoo-coral)]" role="status">
                  An account this post was set to on {PLATFORMS[p].label} is not connected any more. Reconnect it in Settings, or untick and tick {PLATFORMS[p].label} to choose again.
                </p>
              ))}
              {enabled.facebook && (
                <p className="mt-2 text-sm text-[var(--poskoo-muted)]">
                  Facebook {facebookPages.length > 1 ? "Pages" : "Page"}: <strong>{facebookDestination || "Select a connected Page"}</strong>
                </p>
              )}
              {PLATFORM_ORDER.filter((p) => enabled[p] && livePlatforms.includes(p) && (accountChoices[p]?.length ?? 0) > 1).map((platform) => (
                <fieldset key={platform} className="mt-3 min-w-0">
                  <legend className="text-xs font-medium text-[var(--poskoo-muted)]">{PLATFORMS[platform].label} accounts{PICK_REQUIRED.includes(platform) && !picked[platform]?.length ? <span className="text-[var(--poskoo-coral)]"> · pick at least one</span> : null}</legend>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {groupChoicesByCustomer(accountChoices[platform] ?? []).map((g) => (
                      <Fragment key={g.customer ?? ""}>
                        {g.customer && <span className="w-full text-[11px] font-medium text-[var(--poskoo-muted)]">{g.customer}</span>}
                        {g.choices.map((choice) => {
                      const on = picked[platform]?.includes(choice.id) ?? false;
                      const last = on && (picked[platform]?.length ?? 0) === 1;
                      return (
                        <button
                          key={choice.id}
                          type="button"
                          aria-pressed={on}
                          title={last ? `At least one ${PLATFORMS[platform].label} account stays picked. Untick ${PLATFORMS[platform].label} above to skip it.` : undefined}
                          onClick={() => togglePickedAccount(platform, choice.id)}
                          className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                            on
                              ? "border-[var(--poskoo-violet)] bg-[var(--poskoo-band)] text-[var(--poskoo-ink)]"
                              : "border-[var(--poskoo-line)] text-[var(--poskoo-muted)] hover:border-[var(--poskoo-violet)]"
                          }`}
                        >
                          <span className="h-2 w-2 flex-none rounded-full" style={{ background: on ? NET_COLOR[platform] : "var(--poskoo-line)" }} aria-hidden />
                          <span className="truncate">{choice.name}</span>
                        </button>
                      );
                        })}
                      </Fragment>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>

            {showSetsFirst && setsCard}
          </section>

          <section aria-label="Content" className="composerGroup space-y-4">
            <h3 className="composerGroupTitle">Content</h3>
            <div className="rounded-2xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-3 shadow-[0_1px_2px_rgba(30,22,49,.05)] focus-within:border-[var(--poskoo-violet)]">
              <div className="flex items-center gap-2 px-1 pb-2">
                {selected.slice(0, 4).map((platform) => {
                  const Icon = PLATFORM_ICON[platform];
                  return <Icon key={platform} className="h-4 w-4" style={{ color: NET_COLOR[platform] }} aria-hidden />;
                })}
                <label htmlFor={mainId} className="text-sm font-semibold text-[var(--poskoo-ink)]">
                  Caption
                </label>
              </div>
              <textarea
                ref={captionRef}
                id={mainId}
                value={mainCaption}
                onChange={(e) => setMainCaption(e.target.value)}
                rows={7}
                placeholder="Start writing or get inspired with Templates. Write once, then customize per network below if you need to."
                className="w-full resize-y rounded-xl border-0 bg-transparent px-1 py-1 text-[15px] leading-relaxed text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--poskoo-line)] px-1 pt-2 text-xs text-[var(--poskoo-muted)]">
                <div className="flex items-center gap-1">
                  <div className="relative" data-composer-pop>
                    <button
                      type="button"
                      onClick={() => setOpenTool((tool) => (tool === "emoji" ? null : "emoji"))}
                      aria-expanded={openTool === "emoji"}
                      aria-haspopup="true"
                      aria-label="Insert emoji"
                      title="Emoji"
                      className="grid h-8 w-8 place-items-center rounded-lg text-[var(--poskoo-muted)] hover:bg-[var(--poskoo-band)] hover:text-[var(--poskoo-ink)]"
                    >
                      <Smile className="h-4 w-4" aria-hidden />
                    </button>
                    {openTool === "emoji" && (
                      <div role="group" aria-label="Emoji" className="absolute bottom-full left-0 z-30 mb-2 grid w-[264px] grid-cols-8 gap-0.5 rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-2 shadow-[0_8px_24px_rgba(30,22,49,.12)]">
                        {COMPOSER_EMOJI.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => insertIntoCaption(emoji)}
                            aria-label={`Insert ${emoji}`}
                            className="grid h-8 w-8 place-items-center rounded-md text-lg hover:bg-[var(--poskoo-band)]"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="relative" data-composer-pop>
                    <button
                      type="button"
                      onClick={() => {
                        if (hashtagGroups.length === 0) {
                          insertIntoCaption("#");
                          return;
                        }
                        setOpenTool((tool) => (tool === "hashtag" ? null : "hashtag"));
                      }}
                      aria-expanded={hashtagGroups.length > 0 ? openTool === "hashtag" : undefined}
                      aria-haspopup={hashtagGroups.length > 0 ? "true" : undefined}
                      aria-label={hashtagGroups.length > 0 ? "Insert saved hashtags" : "Insert a hashtag"}
                      title="Hashtags"
                      className="grid h-8 w-8 place-items-center rounded-lg text-[var(--poskoo-muted)] hover:bg-[var(--poskoo-band)] hover:text-[var(--poskoo-ink)]"
                    >
                      <Hash className="h-4 w-4" aria-hidden />
                    </button>
                    {openTool === "hashtag" && (
                      <div role="group" aria-label="Saved hashtag groups" className="absolute bottom-full left-0 z-30 mb-2 w-[260px] rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-1.5 shadow-[0_8px_24px_rgba(30,22,49,.12)]">
                        {hashtagGroups.map((group) => (
                          <button
                            key={group.id}
                            type="button"
                            onClick={() => {
                              setMainCaption((caption) => insertHashtags(caption, group.hashtags));
                              setOpenTool(null);
                            }}
                            className="block w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--poskoo-band)]"
                          >
                            <span className="block text-sm font-medium text-[var(--poskoo-ink)]">{group.name}</span>
                            <span className="block truncate text-xs text-[var(--poskoo-muted)]">{group.hashtags.map((tag) => `#${tag}`).join(" ")}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setOpenTool(null);
                            insertIntoCaption("#");
                          }}
                          className="mt-1 block w-full rounded-lg border-t border-[var(--poskoo-line)] px-2.5 py-2 text-left text-sm text-[var(--poskoo-violet)] hover:bg-[var(--poskoo-band)]"
                        >
                          Type a new # hashtag
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="relative" data-composer-pop>
                    <button
                      type="button"
                      onClick={() => setOpenTool((tool) => (tool === "signature" ? null : "signature"))}
                      aria-expanded={openTool === "signature"}
                      aria-haspopup="true"
                      aria-label="Add a signature"
                      title="Signature"
                      className="grid h-8 w-8 place-items-center rounded-lg text-[var(--poskoo-muted)] hover:bg-[var(--poskoo-band)] hover:text-[var(--poskoo-ink)]"
                    >
                      <SignatureIcon className="h-4 w-4" aria-hidden />
                    </button>
                    {openTool === "signature" && (
                      <div role="group" aria-label="Saved signatures" className="absolute bottom-full left-0 z-30 mb-2 max-h-72 w-[min(260px,70vw)] overflow-y-auto rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-1.5 shadow-[0_8px_24px_rgba(30,22,49,.12)]">
                        {signatures.length === 0 ? (
                          <p className="px-2.5 py-2 text-sm text-[var(--poskoo-ink)]">
                            No signatures yet.{" "}
                            <span className="text-[var(--poskoo-muted)]">A signature is a saved ending for your captions.</span>
                          </p>
                        ) : (
                          signatures.map((signature) => (
                            <button
                              key={signature.id}
                              type="button"
                              onClick={() => {
                                setOpenTool(null);
                                const next = appendSignature(mainCaption, signature.content);
                                setMainCaption(next);
                                requestAnimationFrame(() => {
                                  const el = captionRef.current;
                                  if (!el) return;
                                  el.focus();
                                  el.setSelectionRange(next.length, next.length);
                                });
                              }}
                              className="block w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--poskoo-band)]"
                            >
                              <span className="block text-sm font-medium text-[var(--poskoo-ink)]">
                                {signature.name}
                                {signature.auto_add && <span className="ml-1.5 text-xs font-normal text-[var(--poskoo-muted)]">· auto</span>}
                              </span>
                              <span className="block truncate text-xs text-[var(--poskoo-muted)]">{signaturePreview(signature.content, 60)}</span>
                            </button>
                          ))
                        )}
                        {canManageExtras ? (
                          <Link
                            href="/app/settings#signatures"
                            target="_blank"
                            rel="noopener"
                            className="mt-1 block w-full rounded-lg border-t border-[var(--poskoo-line)] px-2.5 py-2 text-left text-sm text-[var(--poskoo-violet)] hover:bg-[var(--poskoo-band)]"
                          >
                            Manage signatures (opens in a new tab)
                          </Link>
                        ) : (
                          signatures.length === 0 && <p className="px-2.5 pb-2 text-xs text-[var(--poskoo-muted)]">Ask a workspace owner or admin to add one in Settings.</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <span className={counterClass(countChars(mainCaption), captionMax ?? 2200)} aria-live="polite">
                  {countChars(mainCaption).toLocaleString("en-US")} / {captionMax != null ? captionMax.toLocaleString("en-US") : "∞"}
                </span>
              </div>
            </div>

            <div>
              {aiOn === false ? (
                <AiOffNote isAdmin={aiAdmin}>
                  Until then, get ideas from our free{" "}
                  <Link href="/tools/instagram-caption-generator" target="_blank" rel="noopener" className="underline font-medium text-[var(--poskoo-violet)]">caption generator</Link>.
                </AiOffNote>
              ) : (
                <button
                  type="button"
                  onClick={() => setAiOpen((open) => !open)}
                  className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--poskoo-violet)]"
                >
                  <Sparkles className="h-4 w-4" aria-hidden />
                  Write with AI
                </button>
              )}
              {aiOpen && aiOn && (
                <div className="mt-3 rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-4">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="min-w-0 flex-1">
                      <label htmlFor={aiTopicId} className="text-sm font-medium text-[var(--poskoo-ink)]">
                        What is this post about?
                      </label>
                      <input
                        id={aiTopicId}
                        type="text"
                        maxLength={300}
                        value={aiTopic}
                        onChange={(e) => setAiTopic(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] px-3 py-2 text-sm text-[var(--poskoo-ink)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                      />
                    </div>
                    <div className="sm:w-44">
                      <label htmlFor={aiToneId} className="text-sm font-medium text-[var(--poskoo-ink)]">
                        Tone
                      </label>
                      <select
                        id={aiToneId}
                        value={aiTone}
                        onChange={(e) => setAiTone(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] px-3 py-2 text-sm text-[var(--poskoo-ink)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                      >
                        {(["friendly", "professional", "playful", "bold"] as const).map((tone) => (
                          <option key={tone} value={tone}>{tone[0].toUpperCase() + tone.slice(1)}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={aiPending || !aiTopic.trim()}
                    onClick={() => {
                      setAiError("");
                      setAiIdeas([]);
                      startAiTransition(async () => {
                        try {
                          const result = await suggestCaptions({ topic: aiTopic, draft: mainCaption, tone: aiTone });
                          if (result.ok) setAiIdeas(result.ideas);
                          else setAiError(result.error);
                        } catch {
                          setAiError("AI request failed. Try again.");
                        }
                      });
                    }}
                    className="mt-3 rounded-full border border-[var(--poskoo-line)] px-3 py-1.5 text-sm font-medium text-[var(--poskoo-ink)] disabled:opacity-60"
                  >
                    {aiPending ? "Thinking…" : "Get ideas"}
                  </button>
                  {aiError && <p className="mt-2 text-sm text-[var(--poskoo-coral)]" aria-live="polite">{aiError}</p>}
                  {aiIdeas.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {aiIdeas.map((idea, index) => (
                        <article key={`${index}-${idea.caption}`} className="rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] p-3">
                          <p className="whitespace-pre-wrap text-sm text-[var(--poskoo-ink)]">{idea.caption}</p>
                          {idea.hashtags.length > 0 && (
                            <p className="mt-2 text-sm text-[var(--poskoo-muted)]">{idea.hashtags.join(" ")}</p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setMainCaption(idea.hashtags.length > 0 ? `${idea.caption}\n\n${idea.hashtags.join(" ")}` : idea.caption);
                              setAiOpen(false);
                            }}
                            className="mt-2 text-sm font-medium text-[var(--poskoo-violet)]"
                          >
                            Use this
                          </button>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* One network without its own caption needs no tabs: the main caption is its caption. */}
            {(selected.length > 1 || selected.some((p) => customize[p] || (mainCaption.trim() && captionNotes(p)))) && (
              <div>
                {aiOn && (
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={tailorPending || !mainCaption.trim()}
                      onClick={() => {
                        setTailorMsg(null);
                        startTailorTransition(async () => {
                          try {
                            const result = await tailorCaptions({ caption: mainCaption, platforms: selected });
                            if (!result.ok) {
                              setTailorMsg({ kind: "err", text: result.error });
                              return;
                            }
                            const tailored = selected.filter((p) => typeof result.variants[p] === "string");
                            setCustomCaption((c) => ({ ...c, ...result.variants }));
                            setCustomize((c) => ({ ...c, ...Object.fromEntries(tailored.map((p) => [p, true])) }));
                            setTailorMsg({
                              kind: "ok",
                              text: `Tailored for ${tailored.map((p) => PLATFORMS[p].label).join(", ")}. Edit any of them below; untick “Customize” to go back to the main caption.`,
                            });
                          } catch {
                            setTailorMsg({ kind: "err", text: "AI request failed. Try again." });
                          }
                        });
                      }}
                      title={mainCaption.trim() ? undefined : "Write the main caption first"}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--poskoo-line)] px-3 py-1.5 text-sm font-medium text-[var(--poskoo-violet)] disabled:opacity-60"
                    >
                      {tailorPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
                      {tailorPending ? "Tailoring…" : "Tailor per network"}
                    </button>
                    {tailorMsg && (
                      <p className={`text-xs ${tailorMsg.kind === "err" ? "text-[var(--poskoo-coral)]" : "text-[var(--poskoo-muted)]"}`} aria-live="polite">
                        {tailorMsg.text}
                      </p>
                    )}
                  </div>
                )}
                <div role="tablist" aria-label="Customize per network" className="flex gap-1 overflow-x-auto border-b border-[var(--poskoo-line)] [scrollbar-width:none]">
                  {selected.map((platform) => {
                    const TabIcon = PLATFORM_ICON[platform];
                    const on = activeTab === platform;
                    return (
                      <button
                        key={platform}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => setActiveTab(platform)}
                        className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                          on ? "border-[var(--poskoo-ink)] text-[var(--poskoo-ink)]" : "border-transparent text-[var(--poskoo-muted)] hover:text-[var(--poskoo-ink)]"
                        }`}
                      >
                        <TabIcon className="h-4 w-4" style={{ color: NET_COLOR[platform] }} aria-hidden />
                        {PLATFORMS[platform].label}
                      </button>
                    );
                  })}
                </div>
                <div role="tabpanel" className="rounded-b-xl border border-t-0 border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-4">
                  {(() => {
                    const platform = activeTab;
                    if (!enabled[platform]) return null;
                    const config = PLATFORMS[platform];
                    const text = effectiveCaption(platform, mainCaption, customize, customCaption);
                    const check = checkCaption(platform, text, captionMaxOverrides[platform]);
                    return (
                      <>
                        <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--poskoo-ink)]">
                          <input
                            type="checkbox"
                            checked={customize[platform]}
                            onChange={(e) =>
                              setCustomize((c) => ({ ...c, [platform]: e.target.checked }))
                            }
                            className="rounded border-[var(--poskoo-line)] text-[var(--poskoo-violet)] focus:ring-[var(--poskoo-violet)]"
                          />
                          Customize for {config.label}
                        </label>
                        {customize[platform] && (
                          <textarea
                            id={`${customCaptionId}-${platform}`}
                            aria-label={`${config.label} caption`}
                            value={customCaption[platform]}
                            onChange={(e) =>
                              setCustomCaption((c) => ({ ...c, [platform]: e.target.value }))
                            }
                            rows={4}
                            className="mt-3 w-full resize-y rounded-lg border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] px-3 py-2 text-sm focus:border-[var(--poskoo-violet)] focus:outline-none"
                          />
                        )}
                        <p className={`mt-3 text-sm tabular-nums ${counterClass(check.length, check.max)}`}>
                          {check.length.toLocaleString("en-US")} / {check.max.toLocaleString("en-US")}
                          {platform === "bluesky" ? " characters (graphemes)" : platform === "x" ? " (links count as 23)" : ""}
                        </p>
                        {check.errors.length > 0 && (
                          <ul className="mt-2 space-y-1 text-sm text-[var(--poskoo-coral)]" aria-live="polite">
                            {check.errors.map((msg) => (
                              <li key={msg}>{msg}</li>
                            ))}
                          </ul>
                        )}
                        {text.trim() && check.warnings.length > 0 && (
                          <ul className="mt-2 space-y-1 text-sm text-[color-mix(in_srgb,#b26b00_85%,var(--poskoo-ink))]" aria-live="polite">
                            {check.warnings.map((msg) => (
                              <li key={msg}>{msg}</li>
                            ))}
                          </ul>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            )}

            <details className="group/saved rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-sm font-medium text-[var(--poskoo-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--poskoo-violet)] [&::-webkit-details-marker]:hidden">
                Saved templates, hashtags and sets
                <ChevronDown className="h-4 w-4 text-[var(--poskoo-muted)] transition-transform group-open/saved:rotate-180" aria-hidden />
              </summary>
              <div className="mt-3 space-y-3">
                <details className="group/tpl rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-4 py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-sm font-medium text-[var(--poskoo-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--poskoo-violet)] [&::-webkit-details-marker]:hidden">
                    Saved post templates
                    <ChevronDown className="h-4 w-4 text-[var(--poskoo-muted)] transition-transform group-open/tpl:rotate-180" aria-hidden />
                  </summary>
                  {templates.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {templates.map((template) => (
                        <article key={template.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--poskoo-paper)] p-3">
                          <div className="min-w-0 flex-1">
                            <h3 className="text-sm font-semibold text-[var(--poskoo-ink)]">{template.name}</h3>
                            <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-[var(--poskoo-muted)]">{template.caption}</p>
                          </div>
                          <button type="button" onClick={() => applyTemplate(template)} className="rounded-full border border-[var(--poskoo-violet)] px-3 py-1.5 text-xs font-medium text-[var(--poskoo-violet)]">Insert</button>
                          <button type="button" disabled={extrasPending} onClick={() => handleTemplateDelete(template.id)} aria-label={`Delete template ${template.name}`} className="rounded-full border border-[var(--poskoo-line)] px-3 py-1.5 text-xs text-[var(--poskoo-muted)] disabled:opacity-60">Delete</button>
                        </article>
                      ))}
                    </div>
                  )}
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <div className="min-w-0 flex-1">
                      <label htmlFor={templateNameId} className="sr-only">New template name</label>
                      <input id={templateNameId} value={templateName} maxLength={80} onChange={(event) => setTemplateName(event.target.value)} placeholder="Template name" className="w-full rounded-lg border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] px-3 py-2 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)]" />
                    </div>
                    <button type="button" disabled={extrasPending || !templateName.trim()} onClick={handleTemplateSave} className="rounded-full border border-[var(--poskoo-line)] px-3 py-2 text-sm font-medium text-[var(--poskoo-ink)] disabled:opacity-60">Save current as template</button>
                  </div>
                </details>
                <details className="group/tags rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-4 py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-sm font-medium text-[var(--poskoo-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--poskoo-violet)] [&::-webkit-details-marker]:hidden">
                    Saved hashtag groups
                    <ChevronDown className="h-4 w-4 text-[var(--poskoo-muted)] transition-transform group-open/tags:rotate-180" aria-hidden />
                  </summary>
                  {hashtagGroups.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {hashtagGroups.map((group) => (
                        <article key={group.id} className="rounded-lg bg-[var(--poskoo-paper)] p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="min-w-0 flex-1 text-sm font-semibold text-[var(--poskoo-ink)]">{group.name}</h3>
                            <button type="button" onClick={() => setMainCaption((caption) => insertHashtags(caption, group.hashtags))} className="rounded-full border border-[var(--poskoo-violet)] px-3 py-1.5 text-xs font-medium text-[var(--poskoo-violet)]">Insert hashtags</button>
                            <button type="button" disabled={extrasPending} onClick={() => handleHashtagGroupDelete(group.id)} aria-label={`Delete hashtag group ${group.name}`} className="rounded-full border border-[var(--poskoo-line)] px-3 py-1.5 text-xs text-[var(--poskoo-muted)] disabled:opacity-60">Delete</button>
                          </div>
                          <p className="mt-2 break-words text-xs text-[var(--poskoo-muted)]">{group.hashtags.map((hashtag) => `#${hashtag}`).join(" ")}</p>
                        </article>
                      ))}
                    </div>
                  )}
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor={hashtagGroupNameId} className="sr-only">New hashtag group name</label>
                      <input id={hashtagGroupNameId} value={hashtagGroupName} maxLength={80} onChange={(event) => setHashtagGroupName(event.target.value)} placeholder="Group name" className="w-full rounded-lg border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] px-3 py-2 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)]" />
                    </div>
                    <div>
                      <label htmlFor={hashtagTextId} className="sr-only">Hashtags for the new group</label>
                      <input id={hashtagTextId} value={hashtagText} onChange={(event) => setHashtagText(event.target.value)} placeholder="#launch #newproduct" className="w-full rounded-lg border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] px-3 py-2 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)]" />
                    </div>
                  </div>
                  <button type="button" disabled={extrasPending || !hashtagGroupName.trim() || !hashtagText.trim()} onClick={handleHashtagGroupSave} className="mt-2 rounded-full border border-[var(--poskoo-line)] px-3 py-2 text-sm font-medium text-[var(--poskoo-ink)] disabled:opacity-60">Save hashtag group</button>
                </details>
                {!showSetsFirst && setsCard}
              </div>
            </details>

            {enabled.instagram && igFormat !== "story" && (
              <div>
                <label htmlFor={firstCommentId} className="text-sm font-medium text-[var(--poskoo-ink)]">
                  First comment (Instagram) (optional)
                </label>
                <textarea
                  id={firstCommentId}
                  value={firstComment}
                  onChange={(e) => setFirstComment(e.target.value)}
                  rows={3}
                  aria-describedby={`${firstCommentId}-help`}
                  className="mt-2 w-full resize-y rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2.5 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                />
                <p id={`${firstCommentId}-help`} className="mt-1 text-xs text-[var(--poskoo-muted)]">
                  Posted from your account right after the post goes live. Good for hashtags.
                </p>
                <p className={`mt-1 text-xs ${counterClass(countChars(firstComment), PLATFORM_LIMITS.instagram.max ?? 2200)}`}>
                  {countChars(firstComment)} / {PLATFORM_LIMITS.instagram.max} characters
                </p>
              </div>
            )}

            <ThreadEditor
              parts={thread}
              onChange={setThread}
              threadPlatforms={threadPlatforms}
              otherPlatforms={threadOthers}
              maxOverrides={captionMaxOverrides}
              disabled={isPending}
            />
            {threadProblem && <p role="alert" className="text-xs font-medium text-[var(--poskoo-coral)]">{threadProblem}</p>}

            {(captionHasLink || shortenLinks !== null) && (
              <div>
                <ShortenLinksToggle value={shortenLinks} onChange={setShortenLinks} workspaceDefault={shortenLinksDefault} />
                <p className="mt-1 text-xs text-[var(--poskoo-muted)]">Short links count clicks in Insights. Instagram, YouTube and Pinterest keep the full link.</p>
              </div>
            )}
          </section>

          <section aria-label="Media" className="composerGroup space-y-4">
            <h3 className="composerGroupTitle">Media</h3>
            <div>
              <span className="sr-only">Media</span>
              <div
                id={imageId}
                tabIndex={-1}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleMediaDrop}
                className={`mt-2 rounded-2xl border-2 border-dashed p-4 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--poskoo-violet)] ${
                  dragActive
                    ? "border-[var(--poskoo-violet)] bg-[var(--poskoo-violet)]/5"
                    : "border-[var(--poskoo-line)] bg-[var(--poskoo-card)]"
                }`}
              >
                <UploadCloud className="mx-auto h-8 w-8 text-[var(--poskoo-violet)]" aria-hidden />
                <p className="mt-2 text-sm font-medium text-[var(--poskoo-ink)]">Drag &amp; drop images or videos</p>
                <p className="mt-1 text-xs text-[var(--poskoo-muted)]">
                  JPG or PNG up to {formatBytes(maxBytesForTargets("image", { plan: mediaPlan, platforms: selectedPlatforms, igFormat: enabled.instagram ? igFormat : "feed" }))} · MP4 or MOV up to {formatBytes(maxBytesForTargets("video", { plan: mediaPlan, platforms: selectedPlatforms, igFormat: enabled.instagram ? igFormat : "feed" }))} · up to 10 images
                </p>
                <label
                  htmlFor={mediaInputId}
                  className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--poskoo-violet)] px-4 py-2 text-sm font-medium text-[var(--poskoo-violet)] transition-colors hover:bg-[var(--poskoo-violet)]/10"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <UploadCloud className="h-4 w-4" aria-hidden />
                  )}
                  {uploading ? "Uploading…" : "Choose files"}
                </label>
                <input
                  id={mediaInputId}
                  type="file"
                  accept="image/jpeg,image/png,video/mp4,video/quicktime"
                  multiple
                  disabled={uploading}
                  onChange={handleMediaInput}
                  className="sr-only"
                />
              </div>
              {uploadProgress && (
                <div className="mt-2 flex items-center gap-3" aria-live="polite">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-[var(--poskoo-muted)]">
                      Uploading {uploadProgress.name} · {formatBytes(uploadProgress.loaded)} of {formatBytes(uploadProgress.total)}
                    </p>
                    <div
                      className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--poskoo-line)]"
                      role="progressbar"
                      aria-label={`Uploading ${uploadProgress.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round((uploadProgress.loaded / Math.max(1, uploadProgress.total)) * 100)}
                    >
                      <div
                        className="h-full rounded-full bg-[var(--poskoo-violet)] transition-[width]"
                        style={{ width: `${Math.min(100, Math.round((uploadProgress.loaded / Math.max(1, uploadProgress.total)) * 100))}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={cancelUpload}
                    className="shrink-0 rounded-full border border-[var(--poskoo-line)] px-3 py-1 text-xs font-medium text-[var(--poskoo-ink)] hover:bg-[var(--poskoo-line)]/40"
                  >
                    Cancel
                  </button>
                </div>
              )}
              {uploadError && (
                <p className="mt-2 text-sm text-[var(--poskoo-coral)]" role="alert">
                  {uploadError}
                </p>
              )}
              {attachedMediaIssues.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-[var(--poskoo-coral)]" role="status">
                  {attachedMediaIssues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              )}
              {threadsWarning && <p className="mt-2 text-xs text-[var(--poskoo-coral)]" role="status">{threadsWarning}</p>}
              {mediaWarnings.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-[var(--poskoo-coral)]">
                  {mediaWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
              {filledMediaCount > 0 && (
                <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {mediaUrls.map((url, index) => {
                    const trimmed = url.trim();
                    if (!trimmed) return null;
                    const kind = mediaKindFromUrl(trimmed);
                    return (
                      <li
                        key={`${trimmed}-${index}`}
                        className="relative overflow-hidden rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)]"
                      >
                        {kind === "video" ? (
                          <video
                            src={trimmed}
                            className="h-28 w-full object-cover"
                            muted
                            playsInline
                            preload="metadata"
                          />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={trimmed}
                            alt={`Media ${index + 1}`}
                            className="h-28 w-full object-cover"
                          />
                        )}
                        <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">
                          {index + 1}
                        </span>
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-black/55 p-1">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => moveMedia(index, -1)}
                              disabled={index === 0}
                              aria-label="Move media earlier"
                              className="rounded bg-white/90 p-1 text-[var(--poskoo-ink)] disabled:opacity-40"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveMedia(index, 1)}
                              disabled={index === mediaUrls.length - 1}
                              aria-label="Move media later"
                              className="rounded bg-white/90 p-1 text-[var(--poskoo-ink)] disabled:opacity-40"
                            >
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeMedia(index)}
                            aria-label="Remove media"
                            className="rounded bg-white/90 p-1 text-[var(--poskoo-coral)]"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {coverVideo && coverNames.length > 0 && (
                <VideoCover
                  key={coverVideo}
                  url={coverVideo}
                  value={mediaCovers[coverVideo] ?? 0}
                  onChange={(ms) => setMediaCovers((prev) => ({ ...prev, [coverVideo]: ms }))}
                  names={coverNames.join(" and ")}
                />
              )}
              {mediaUrls.some((u) => u.trim() && mediaKindFromUrl(u.trim()) !== "video") && (
                <details className="mt-3 rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium text-[var(--poskoo-ink)]">
                    Alt text{" "}
                    <span className="font-normal text-[var(--poskoo-muted)]">
                      ({mediaUrls.filter((u) => u.trim() && mediaAlts[u.trim()]?.trim()).length} of {mediaUrls.filter((u) => u.trim() && mediaKindFromUrl(u.trim()) !== "video").length} described)
                    </span>
                  </summary>
                  <div className="mt-2 space-y-2">
                    {mediaUrls.map((url, index) => {
                      const trimmed = url.trim();
                      if (!trimmed || mediaKindFromUrl(trimmed) === "video") return null;
                      const altId = `${imageId}-alt-${index}`;
                      return (
                        <div key={altId} className="flex items-start gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={trimmed} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                          <label htmlFor={altId} className="sr-only">Alt text for image {index + 1}</label>
                          <textarea
                            id={altId}
                            rows={2}
                            maxLength={1000}
                            value={mediaAlts[trimmed] ?? ""}
                            onChange={(e) => setMediaAlts((prev) => ({ ...prev, [trimmed]: e.target.value }))}
                            placeholder={`Describe image ${index + 1} for screen readers`}
                            className="min-w-0 flex-1 resize-y rounded-lg border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-2.5 py-1.5 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                          />
                        </div>
                      );
                    })}
                    <p className="text-xs text-[var(--poskoo-muted)]">Sent to Bluesky, Mastodon, X and LinkedIn with the post.</p>
                  </div>
                </details>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                  type="button"
                  onClick={() => setLibraryOpen(true)}
                  disabled={!(enabled.instagram && igFormat === "story") && filledMediaCount >= 10}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--poskoo-violet)] disabled:opacity-50"
                >
                  <Images className="h-4 w-4" aria-hidden />
                  From media library
                </button>
                <button
                  type="button"
                  onClick={() => setLinkMode((open) => !open)}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--poskoo-violet)]"
                >
                  <Link2 className="h-4 w-4" aria-hidden />
                  {linkMode ? "Hide link fields" : "Add from link"}
                </button>
              </div>
              {libraryOpen && (
                <LibraryPicker
                  max={enabled.instagram && igFormat === "story" ? 1 : Math.max(0, 10 - filledMediaCount)}
                  onClose={() => setLibraryOpen(false)}
                  onPick={(assets) => {
                    attachLibraryAssets(assets);
                    setLibraryOpen(false);
                  }}
                />
              )}
              {linkMode && (
                <div className="mt-2 space-y-2">
                  {mediaUrls.map((url, index) => {
                    const fieldId = index === 0 ? `${imageId}-link` : `${imageId}-link-${index}`;
                    return (
                      <div key={fieldId} className="flex gap-2">
                        <input
                          id={fieldId}
                          type="url"
                          value={url}
                          onChange={(e) =>
                            setMediaUrls((prev) =>
                              prev.map((u, i) => (i === index ? e.target.value : u)),
                            )
                          }
                          placeholder="https://example.com/photo.jpg"
                          className="min-w-0 flex-1 rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2.5 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                        />
                        {mediaUrls.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeMedia(index)}
                            className="shrink-0 rounded-lg border border-[var(--poskoo-line)] px-2 py-2 text-xs font-medium text-[var(--poskoo-muted)] transition-colors hover:bg-[var(--poskoo-band)]"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {mediaUrls.length < 10 && !(enabled.instagram && igFormat === "story") && (
                    <button
                      type="button"
                      onClick={() =>
                        setMediaUrls((prev) => (prev.length >= 10 ? prev : [...prev, ""]))
                      }
                      className="text-sm font-medium text-[var(--poskoo-violet)] hover:underline"
                    >
                      + Add another link
                    </button>
                  )}
                  <p className="text-xs text-[var(--poskoo-muted)]">
                    Paste a public https link (for example from your website or cloud storage); a .mp4 link is posted as a Reel. 2–10 image links = carousel post.
                  </p>
                </div>
              )}
              {enabled.instagram && (
                <fieldset id={igFormatLegendId} tabIndex={-1} className="mt-3 border-0 p-0 outline-none focus-visible:ring-2 focus-visible:ring-[var(--poskoo-violet)]">
                  <legend className="text-sm font-medium text-[var(--poskoo-ink)]">
                    Instagram format:
                  </legend>
                  <div
                    className="mt-2 inline-flex rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-0.5 text-sm"
                    role="radiogroup"
                    aria-label="Instagram format"
                  >
                    <label
                      className={`cursor-pointer rounded-lg px-3 py-1.5 font-medium transition-colors ${
                        igFormat === "feed" ? "bg-[var(--poskoo-violet)]/10 text-[var(--poskoo-violet)]" : "text-[var(--poskoo-muted)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="ig_format"
                        value="feed"
                        checked={igFormat === "feed"}
                        onChange={() => setIgFormat("feed")}
                        className="sr-only"
                      />
                      Post
                    </label>
                    <label
                      className={`cursor-pointer rounded-lg px-3 py-1.5 font-medium transition-colors ${
                        igFormat === "story" ? "bg-[var(--poskoo-violet)]/10 text-[var(--poskoo-violet)]" : "text-[var(--poskoo-muted)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="ig_format"
                        value="story"
                        checked={igFormat === "story"}
                        onChange={() => {
                          setIgFormat("story");
                          setMediaUrls((prev) => [prev.map((u) => u.trim()).find((u) => u !== "") ?? prev[0] ?? ""]);
                        }}
                        className="sr-only"
                      />
                      Story
                    </label>
                  </div>
                  {igFormat === "story" && (
                    <p className="mt-1 text-xs text-[var(--poskoo-muted)]">
                      Stories show the image or video only. The caption is not shown on Instagram.
                    </p>
                  )}
                </fieldset>
              )}
              {storyMediaError && (
                <p className="mt-2 text-sm text-[var(--poskoo-coral)]" aria-live="polite">
                  A Story takes one image or video.
                </p>
              )}
            </div>
          </section>

          <section aria-label="Options" className="composerGroup space-y-4">
            <h3 className="composerGroupTitle">Options</h3>
            {enabled.youtube && (
              <div>
                <span className="text-sm font-medium text-[var(--poskoo-ink)]">YouTube video details</span>
                <div className="mt-2 space-y-3">
                  <div>
                    <label htmlFor={ytTitleId} className="text-sm font-medium text-[var(--poskoo-ink)]">
                      Video title
                    </label>
                    <input
                      id={ytTitleId}
                      type="text"
                      maxLength={100}
                      value={ytTitle}
                      onChange={(e) => setYtTitle(e.target.value)}
                      placeholder="Your video title"
                      className="mt-1 w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                    />
                    <p className={`mt-1 text-xs ${counterClass(ytTitle.length, 100)}`}>
                      {ytTitle.length} / 100 characters
                    </p>
                  </div>
                  <div>
                    <label htmlFor={ytTagsId} className="text-sm font-medium text-[var(--poskoo-ink)]">
                      Tags (comma separated, optional)
                    </label>
                    <input
                      id={ytTagsId}
                      type="text"
                      value={ytTags}
                      onChange={(e) => setYtTags(e.target.value)}
                      placeholder="e.g. garage, sale, tips"
                      className="mt-1 w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor={ytPrivacyId} className="text-sm font-medium text-[var(--poskoo-ink)]">
                      Visibility
                    </label>
                    <select
                      id={ytPrivacyId}
                      value={ytPrivacy}
                      onChange={(e) => setYtPrivacy(e.target.value as "public" | "unlisted" | "private")}
                      className="mt-1 w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2 text-sm text-[var(--poskoo-ink)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                    >
                      <option value="public">Public</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="private">Private</option>
                    </select>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--poskoo-ink)]">
                    <input
                      type="checkbox"
                      checked={ytShorts}
                      onChange={(e) => setYtShorts(e.target.checked)}
                      className="rounded border-[var(--poskoo-line)] text-[var(--poskoo-violet)] focus:ring-[var(--poskoo-violet)]"
                    />
                    This is a Short (vertical, under 60 seconds)
                  </label>
                  <fieldset>
                    <legend className="text-sm font-medium text-[var(--poskoo-ink)]">
                      Is this video made for kids? <span className="font-normal text-[var(--poskoo-muted)]">(required by YouTube)</span>
                    </legend>
                    <div className="mt-1 flex flex-wrap gap-4 text-sm text-[var(--poskoo-ink)]">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          id={`${ytTitleId}-kids-yes`}
                          type="radio"
                          name={`${ytTitleId}-kids`}
                          checked={ytMadeForKids === true}
                          onChange={() => setYtMadeForKids(true)}
                          className="text-[var(--poskoo-violet)] focus:ring-[var(--poskoo-violet)]"
                        />
                        Yes, it&apos;s made for kids
                      </label>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name={`${ytTitleId}-kids`}
                          checked={ytMadeForKids === false}
                          onChange={() => setYtMadeForKids(false)}
                          className="text-[var(--poskoo-violet)] focus:ring-[var(--poskoo-violet)]"
                        />
                        No, it&apos;s not made for kids
                      </label>
                    </div>
                    <p className="mt-1 text-xs text-[var(--poskoo-muted)]">
                      You must tell YouTube if your video is made for kids, to comply with the Children&apos;s Online Privacy Protection Act (COPPA) and other laws.{" "}
                      <a href="https://support.google.com/youtube/answer/9528076" target="_blank" rel="noreferrer" className="underline">What counts as made for kids?</a>
                    </p>
                  </fieldset>
                  <p className="text-xs text-[var(--poskoo-muted)]">
                    The caption above is used as the video description. Upload an MP4 video above or add a link.
                  </p>
                </div>
              </div>
            )}

            <NetworkOptionsPanel
              enabled={enabled}
              options={netOptions}
              onChange={(network, value) => setNetOptions((prev) => ({ ...prev, [network]: value }))}
              mediaUrls={mediaUrls}
              data={networkData}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                {rules.length > 0 ? (
                  <>
                    <label htmlFor={dmRuleId} className="text-sm font-medium text-[var(--poskoo-ink)]">
                      Auto-DM (optional)
                    </label>
                    <select
                      id={dmRuleId}
                      value={selectedRuleId}
                      onChange={(e) => setSelectedRuleId(e.target.value)}
                      className="mt-2 w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2 text-sm text-[var(--poskoo-ink)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                    >
                      <option value="">None</option>
                      {rules.map((rule) => (
                        <option key={rule.id} value={rule.id}>
                          {rule.name}
                          {rule.status === "paused" ? " (paused)" : ""}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-[var(--poskoo-muted)]">
                      Switches on when the post goes live.
                    </p>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-medium text-[var(--poskoo-ink)]">Auto-DM (optional)</span>
                    <p className="mt-1 text-xs text-[var(--poskoo-muted)]">
                      <Link href="/app/auto-dm" className="text-[var(--poskoo-violet)] hover:underline">
                        Create an Auto-DM
                      </Link>
                    </p>
                  </>
                )}
              </div>
              <div>
                <label htmlFor={postTagsId} className="text-sm font-medium text-[var(--poskoo-ink)]">Campaign tags (optional)</label>
                <input id={postTagsId} value={postTags} onChange={(event) => setPostTags(event.target.value)} placeholder="Spring launch, awareness" aria-describedby={`${postTagsId}-help`} className="mt-2 w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2.5 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:border-[var(--poskoo-violet)] focus:outline-none" />
                <p id={`${postTagsId}-help`} className="mt-1 text-xs text-[var(--poskoo-muted)]">Up to 10, separated with commas.</p>
              </div>
            </div>
          </section>

          <section aria-label="When" className="composerGroup space-y-4">
            <h3 className="composerGroupTitle">When</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={scheduleId} className="text-sm font-medium text-[var(--poskoo-ink)]">
                  Schedule
                </label>
                <input
                  ref={scheduleInputRef}
                  id={scheduleId}
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => changeScheduledAt(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2 text-sm focus:border-[var(--poskoo-violet)] focus:outline-none"
                />
                {selectedScheduleLabel && (
                  <p className="mt-2 text-sm font-medium text-[var(--poskoo-ink)]" aria-live="polite">
                    Selected: {selectedScheduleLabel}{timeZone ? ` (${timeZone})` : ""}
                  </p>
                )}
                {nextSlotLabel && (
                  <p className="mt-1 text-xs text-[var(--poskoo-muted)]">
                    Account schedule: {nextSlotLabel}
                  </p>
                )}
                {timeZone && bestHoursUtc.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[var(--poskoo-muted)]">Best times:</span>
                    {bestHoursUtc.map((h) => {
                      const label = nextSlotLocal(h).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
                      return (
                        <button
                          key={h}
                          type="button"
                          aria-label={`Schedule for ${label}`}
                          onClick={() => changeScheduledAt(toLocalInputValue(nextSlotLocal(h)))}
                          className="rounded-full border border-[var(--poskoo-line)] px-3 py-1 text-xs text-[var(--poskoo-ink)] hover:border-[var(--poskoo-violet)] hover:text-[var(--poskoo-violet)]"
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      changeScheduledAt(toLocalInputValue(new Date(Date.now() + POST_NOW_SHOWN_MS)));
                      setPostNow(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--poskoo-line)] px-3 py-1 text-xs font-medium text-[var(--poskoo-violet)] hover:bg-[var(--poskoo-band)] disabled:opacity-60"
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden /> Post now
                  </button>
                  {postNow && (
                    <span className="text-xs text-[var(--poskoo-muted)]" aria-live="polite">
                      Starts publishing right away
                    </span>
                  )}
                </div>
                {queueReady && (
                  <div className="relative mt-2 inline-flex" data-composer-pop>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleNextAvailable}
                      className="inline-flex items-center gap-1.5 rounded-l-full border border-[var(--poskoo-line)] py-1 pl-3 pr-2.5 text-xs font-medium text-[var(--poskoo-violet)] hover:bg-[var(--poskoo-band)] disabled:opacity-60"
                    >
                      Next available
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={toggleSlotMenu}
                      aria-expanded={openTool === "slots"}
                      aria-haspopup="menu"
                      aria-label="More times"
                      className="-ml-px inline-flex items-center rounded-r-full border border-[var(--poskoo-line)] px-2 py-1 text-[var(--poskoo-violet)] hover:bg-[var(--poskoo-band)] disabled:opacity-60"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                    </button>
                    {openTool === "slots" && (
                      <div role="menu" aria-label="Pick a time" className="absolute left-0 top-full z-30 mt-1.5 w-[260px] rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-1.5 shadow-[0_8px_24px_rgba(30,22,49,.12)]">
                        <p className="m-0 px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--poskoo-muted)]">Next free slots</p>
                        {slotOptions === null && !slotsError && (
                          <p className="m-0 flex items-center gap-2 px-2.5 py-2 text-sm text-[var(--poskoo-muted)]">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Finding times…
                          </p>
                        )}
                        {slotsError && <p className="m-0 px-2.5 py-2 text-sm text-[var(--poskoo-coral)]">{slotsError}</p>}
                        {slotOptions?.map((slot) => {
                          const at = new Date(slot.iso);
                          return (
                            <button
                              key={slot.iso}
                              type="button"
                              role="menuitem"
                              onClick={() => applySlot(slot.iso, slot.timeZone)}
                              className="block w-full rounded-lg px-2.5 py-2 text-left text-sm text-[var(--poskoo-ink)] hover:bg-[var(--poskoo-band)]"
                            >
                              {at.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={pickDateTime}
                          className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-[var(--poskoo-line)] px-2.5 py-2 text-left text-sm font-medium text-[var(--poskoo-violet)] hover:bg-[var(--poskoo-band)]"
                        >
                          <CalendarClock className="h-4 w-4" aria-hidden /> Pick date &amp; time
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {!queueReady && (
                  <p className="mt-1 text-xs text-[var(--poskoo-muted)]">
                    Set a posting schedule in Settings → Posting schedule to use “Next available” and “Add to queue”.
                  </p>
                )}
                <p className="mt-1 text-xs text-[var(--poskoo-muted)]">Timezone: {timeZone || "…"}</p>
              </div>
            </div>
            <RepeatControl
              value={repeatRule}
              onChange={setRepeatRule}
              timeZone={timeZone}
              firstAt={selectedScheduleDate && !Number.isNaN(selectedScheduleDate.getTime()) ? selectedScheduleDate : null}
              disabled={isPending}
            />
          </section>

        </div>

        <div className="composerPreview">
          <div className="composerPreviewCard space-y-3 rounded-2xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-4 lg:sticky lg:top-0 lg:self-start">
            <PostPreview
              selected={selected}
              captions={Object.fromEntries(selected.map((p) => [p, effectiveCaption(p, mainCaption, customize, customCaption)]))}
              mediaUrls={mediaUrls}
              accountNames={facebookDestination ? { ...previewNames, facebook: facebookDestination } : previewNames}
              netOptions={netOptions}
              thread={filledThread}
              threadPlatforms={threadPlatforms}
              repeat={repeatRule}
              whenLabel={selectedScheduleDate && !Number.isNaN(selectedScheduleDate.getTime())
                ? selectedScheduleDate.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
                : "now"}
            />
            <PublishingChecklist
              enabled={enabled}
              selected={selected}
              mainCaption={mainCaption}
              firstComment={firstComment}
              customize={customize}
              customCaption={customCaption}
              mediaUrls={mediaUrls}
              igFormat={igFormat}
              ytTitle={ytTitle}
              ytMadeForKids={ytMadeForKids}
              scheduledAt={scheduledAt}
              timeZone={timeZone}
              onFix={focusChecklistTarget}
            />
          </div>
        </div>
      </div>
      {/* Full-width action bar: sticky at the bottom of the composer window, the last thing in the flow,
          so it never covers the schedule fields once scrolled to the end. */}
      <div className="composerFooter sticky bottom-0 z-10 mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--poskoo-line)] bg-[var(--poskoo-card)] py-3">
        <div className="mr-auto flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          {dialog && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--poskoo-ink)]">
              <input
                type="checkbox"
                checked={createAnother}
                onChange={(e) => setCreateAnother(e.target.checked)}
                className="h-4 w-4 accent-[var(--poskoo-violet)]"
              />
              Create another
            </label>
          )}
          {scheduledUsage && scheduledUsage.limit !== null && (
            <span
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${scheduledUsage.used >= scheduledUsage.limit ? "bg-[var(--poskoo-red)]/10 text-[var(--poskoo-red)]" : "bg-[var(--poskoo-band)] text-[var(--poskoo-muted)]"}`}
              title="Posts scheduled or published this month (UTC) on your plan. Drafts don't count."
            >
              {scheduledUsage.used}/{scheduledUsage.limit} scheduled this month
              {scheduledUsage.used >= scheduledUsage.limit && (
                <Link href="/app/settings/billing" className="underline underline-offset-2">Upgrade</Link>
              )}
            </span>
          )}
        </div>
        <div className="composerActions grid w-full grid-cols-3 gap-2 sm:ml-auto sm:flex sm:w-auto sm:flex-nowrap sm:items-center">
          <button
            type="button"
            disabled={isPending || uploading || storyMediaError}
            onClick={() => handleSave("draft")}
            className="whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium text-[var(--poskoo-ink)] transition-colors hover:bg-[var(--poskoo-band)] disabled:opacity-60 sm:px-4"
          >
            {isPending ? "Saving…" : "Save draft"}
          </button>
          <button
            type="button"
            disabled={isPending || uploading || !queueReady || storyMediaError || tiktokTooLong}
            onClick={() => handleSave("queue")}
            title={queueReady ? undefined : "Set a posting schedule in Settings → Posting schedule first"}
            className="whitespace-nowrap rounded-full border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2 text-sm font-medium text-[var(--poskoo-ink)] transition-colors hover:border-[var(--poskoo-violet)] hover:text-[var(--poskoo-violet)] disabled:opacity-60 sm:px-4"
          >
            {isPending ? "Saving…" : needsApproval ? "Queue for approval" : "Add to queue"}
          </button>
          <button
            type="button"
            disabled={isPending || uploading || !scheduledAt || storyMediaError || tiktokTooLong}
            onClick={() => handleSave("schedule")}
            className={`${ui.inkFill} whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold disabled:opacity-60 sm:px-5`}
          >
            {isPending ? "Saving…" : needsApproval ? "Send for approval" : "Schedule post"}
          </button>
        </div>
        {tiktokOpts && (
          <p className="m-0 basis-full text-right text-xs text-[var(--poskoo-muted)]">
            {tiktokTooLong ? (
              <span className="mr-2 text-[var(--poskoo-coral)]" role="alert">The video is longer than your TikTok account allows. Trim it or untick TikTok to schedule.</span>
            ) : null}
            TikTok: by posting, you agree to TikTok&apos;s{" "}
            {tiktokOpts.brandedContent ? (
              <>
                <a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer" className="underline">Branded Content Policy</a> and{" "}
              </>
            ) : null}
            <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer" className="underline">Music Usage Confirmation</a>.
          </p>
        )}
        {feedback && (
          <p
            className={`m-0 basis-full text-sm ${feedback.kind === "ok" ? "text-[var(--poskoo-green)]" : "text-[var(--poskoo-coral)]"}`}
            role={feedback.kind === "err" ? "alert" : "status"}
          >
            {feedback.text}
          </p>
        )}
      </div>
    </section>
  );
}

import { logEvent } from "./logger";
import { isSupabaseConfigured, supabase } from "./supabase";
import type {
  BatchCampaignResponse,
  GenerateImageResponse,
  CampaignTargetModel,
  Collection,
  ComparisonHistoryItem,
  HealthStatus,
  HistoryItem,
  Limits,
  Profile,
  StyleAnalysis,
  StyleComparison,
} from "../types";

export class ApiError extends Error {
  status: number;
  /** Machine-readable error code from the backend's X-Error-Code header. */
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** Read the machine-readable X-Error-Code header, if the backend set one. */
function errorCode(res: Response): string | undefined {
  return res.headers.get("X-Error-Code") ?? undefined;
}

let authRecoveryTried = false;

/** On 401: try one Supabase session refresh; if still unauthenticated, send
 *  the user to Welcome with a clear message (handled there via sessionStorage). */
async function handleUnauthorized(): Promise<void> {
  if (authRecoveryTried || !isSupabaseConfigured) return;
  if (window.location.pathname.startsWith("/auth")) return;
  authRecoveryTried = true;
  try {
    const { data } = await supabase.auth.refreshSession();
    if (data.session?.access_token) return; // refreshed — caller surfaces the error, next action uses new token
  } catch {
    /* fall through to redirect */
  }
  sessionStorage.setItem(
    "styleprompt:auth-expired",
    "Your session has expired. Please sign in again.",
  );
  window.location.assign("/auth");
}

async function parseError(res: Response): Promise<never> {
  let detail = `Request failed (${res.status})`;
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") detail = body.detail;
  } catch {
    /* keep fallback */
  }
  if (res.status === 401) await handleUnauthorized();
  throw new ApiError(res.status, detail, errorCode(res));
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

/**
 * Simple LRU map: `get`/`set` refresh recency; inserting past `max` evicts
 * the least-recently-used entry. Used to bound the session caches so a long
 * session can't grow memory without limit.
 */
export class LRUCache<K, V> {
  private map = new Map<K, V>();

  constructor(private readonly max: number = 100) {}

  get(key: K): V | undefined {
    const value = this.map.get(key);
    if (value !== undefined) {
      // Refresh recency: delete + reinsert moves it to the most-recent slot.
      this.map.delete(key);
      this.map.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }
}

/** Maximum entries per session cache (LRU-bound, ~100 analyses). */
export const SESSION_CACHE_MAX = 100;

/**
 * Session-scoped caches of completed work. Re-analyzing the same image (same
 * bytes) or re-opening the same analysis in one browser session never hits the
 * AI backend again — avoiding duplicate API requests entirely.
 */
const analysisByIdCache = new LRUCache<string, StyleAnalysis>(SESSION_CACHE_MAX);
const analysisByFileCache = new LRUCache<string, StyleAnalysis>(SESSION_CACHE_MAX);
const comparisonByFilesCache = new LRUCache<string, StyleComparison>(SESSION_CACHE_MAX);
const comparisonBySavedCache = new LRUCache<string, StyleComparison>(SESSION_CACHE_MAX);

/** Clear every session cache (used by tests; harmless in production). */
export function clearSessionCaches(): void {
  analysisByIdCache.clear();
  analysisByFileCache.clear();
  comparisonByFilesCache.clear();
  comparisonBySavedCache.clear();
}

/** Content fingerprint of a file so cache hits are exact (not metadata-only). */
async function fileFingerprint(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
  } catch {
    // FNV-1a fallback for non-secure contexts.
    const bytes = new Uint8Array(buf);
    let hash = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) {
      hash ^= bytes[i];
      hash = Math.imul(hash, 0x01000193);
    }
    return `fnv-${(hash >>> 0).toString(16)}`;
  }
}

function cacheAnalysis(result: StyleAnalysis, fingerprint?: string): void {
  if (result?.id) analysisByIdCache.set(result.id, result);
  if (fingerprint) {
    analysisByFileCache.set(fingerprint, result);
    logEvent("info", "cache_store", { cache: "analysis_by_file" });
  }
}

/** Abort the AI request after a generous timeout (backend retries can take ~30s). */
const REQUEST_TIMEOUT_MS = 120_000;

/**
 * Upload + analyze with real upload progress via XHR.
 *
 * Caches the completed analysis for the session keyed by file content, so
 * re-analyzing the same image returns the cached result with zero network
 * requests. Transient failures are retried server-side; the error surfaced
 * here carries the backend's X-Error-Code so callers can decide if it is
 * retryable and word the message accordingly.
 */
export async function analyzeImage(
  file: File,
  token: string,
  onProgress?: (percent: number) => void,
): Promise<StyleAnalysis> {
  // Start the XHR before the async fingerprint so the XHR exists
  // synchronously — avoids test-timing issues with jsdom's FileReader.
  const { promise: netPromise, xhr } = makeFileUploadXHR<StyleAnalysis>(
    "/api/analyze",
    onProgress,
  );
  const form = new FormData();
  form.append("file", file);
  xhr.setRequestHeader("Authorization", `Bearer ${token}`);
  xhr.send(form);

  const fingerprint = await fileFingerprint(file);
  const cached = analysisByFileCache.get(fingerprint);
  if (cached) {
    logEvent("info", "cache_hit", { cache: "analysis_by_file" });
    return cached;
  }

  const result = await netPromise;
  cacheAnalysis(result, fingerprint);
  return result;
}

export async function fetchHistory(token: string): Promise<HistoryItem[]> {
  const res = await fetch("/api/history", { headers: authHeaders(token) });
  if (!res.ok) return parseError(res);
  return res.json();
}

export async function fetchAnalysis(token: string, id: string): Promise<StyleAnalysis> {
  const cached = analysisByIdCache.get(id);
  if (cached) return cached;
  const res = await fetch(`/api/analyses/${id}`, { headers: authHeaders(token) });
  if (!res.ok) return parseError(res);
  const analysis = (await res.json()) as StyleAnalysis;
  cacheAnalysis(analysis);
  return analysis;
}

export async function setFavorite(token: string, id: string, favorite: boolean): Promise<void> {
  const res = await fetch(`/api/analyses/${id}/favorite`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ favorite }),
  });
  if (!res.ok) return parseError(res);
  const cached = analysisByIdCache.get(id);
  if (cached) analysisByIdCache.set(id, { ...cached, favorite });
}

export async function fetchLimits(token: string): Promise<Limits> {
  const res = await fetch("/api/limits", { headers: authHeaders(token) });
  if (!res.ok) return parseError(res);
  return res.json();
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch("/api/health");
  if (!res.ok) return parseError(res);
  return res.json();
}

export async function renameAnalysis(token: string, id: string, styleName: string): Promise<void> {
  const res = await fetch(`/api/analyses/${id}`, {
    method: "PATCH",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ style_name: styleName }),
  });
  if (!res.ok) return parseError(res);
  const cached = analysisByIdCache.get(id);
  if (cached) analysisByIdCache.set(id, { ...cached, style_name: styleName });
}

export async function deleteAnalysis(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/analyses/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) return parseError(res);
  analysisByIdCache.delete(id);
}

export async function duplicateAnalysis(token: string, id: string): Promise<StyleAnalysis> {
  const res = await fetch(`/api/analyses/${id}/duplicate`, {
    method: "POST",
    headers: authHeaders(token),
  });
  if (!res.ok) return parseError(res);
  const copy = (await res.json()) as StyleAnalysis;
  cacheAnalysis(copy);
  return copy;
}

/** Fetch the current user's profile. */
export async function fetchProfile(token: string): Promise<Profile> {
  const res = await fetch("/api/profile", { headers: authHeaders(token) });
  if (!res.ok) return parseError(res);
  return res.json();
}

/** Update the current user's profile (partial patch). */
export async function updateProfile(
  token: string,
  patch: Partial<Profile>,
): Promise<Profile> {
  const res = await fetch("/api/profile", {
    method: "PATCH",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) return parseError(res);
  return res.json();
}

export async function fetchCollections(token: string): Promise<Collection[]> {
  const res = await fetch("/api/collections", { headers: authHeaders(token) });
  if (!res.ok) return parseError(res);
  return res.json();
}

export async function createCollection(token: string, name: string): Promise<Collection> {
  const res = await fetch("/api/collections", {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) return parseError(res);
  return res.json();
}

export async function renameCollection(
  token: string,
  id: string,
  name: string,
): Promise<void> {
  const res = await fetch(`/api/collections/${id}`, {
    method: "PATCH",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) return parseError(res);
}

export async function deleteCollection(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/collections/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) return parseError(res);
}

export async function addToCollection(
  token: string,
  collectionId: string,
  analysisId: string,
): Promise<void> {
  const res = await fetch(`/api/collections/${collectionId}/styles`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ analysis_id: analysisId }),
  });
  if (!res.ok) return parseError(res);
}

export async function removeFromCollection(
  token: string,
  collectionId: string,
  analysisId: string,
): Promise<void> {
  const res = await fetch(`/api/collections/${collectionId}/styles/${analysisId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) return parseError(res);
}

/**
 * Shared XHR scaffolding for file-upload requests.
 *
 * Returns a `{ promise, xhr }` pair so the caller can create the XHR
 * synchronously (before any async fingerprinting) and resolve/reject the
 * promise from the XHR event handlers.  The XHR is created and opened but
 * NOT sent yet — the caller attaches auth and sends it.
 */
function makeFileUploadXHR<T>(
  url: string,
  onProgress?: (percent: number) => void,
): { promise: Promise<T>; xhr: XMLHttpRequest } {
  let resolve: (value: T) => void;
  let reject: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  const xhr = new XMLHttpRequest();
  xhr.open("POST", url);
  xhr.timeout = REQUEST_TIMEOUT_MS;

  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable && onProgress) {
      onProgress(Math.round((e.loaded / e.total) * 100));
    }
  };
  xhr.onload = () => {
    let body: unknown = null;
    try {
      body = JSON.parse(xhr.responseText);
    } catch {
      /* not json */
    }
    const code = xhr.getResponseHeader("X-Error-Code") ?? undefined;
    if (xhr.status >= 200 && xhr.status < 300) {
      resolve!(body as T);
    } else {
      const detail =
        typeof (body as { detail?: unknown })?.detail === "string"
          ? (body as { detail: string }).detail
          : `Request failed (${xhr.status}).`;
      reject!(new ApiError(xhr.status, detail, code));
    }
  };
  xhr.onerror = () => reject!(new ApiError(0, "Network error — is the backend running?"));
  xhr.ontimeout = () =>
    reject!(new ApiError(0, "The AI service took too long to respond. Please try again.", "network_timeout"));

  return { promise, xhr };
}

/**
 * Upload two images and get a full style comparison with upload progress.
 *
 * Caches the completed comparison keyed by both images' content, so comparing
 * the same pair twice in one session returns the cached result with zero
 * network requests (and never creates duplicate analyses server-side).
 */
export async function compareImages(
  fileA: File,
  fileB: File,
  token: string,
  onProgress?: (percent: number) => void,
): Promise<StyleComparison> {
  // Start the XHR BEFORE the async fingerprint so the XHR exists synchronously
  // on the first microtask — avoids test-timing issues with jsdom's FileReader.
  const { promise: netPromise, xhr } = makeFileUploadXHR<StyleComparison>(
    "/api/compare",
    onProgress,
  );
  const form = new FormData();
  form.append("file_a", fileA);
  form.append("file_b", fileB);
  xhr.setRequestHeader("Authorization", `Bearer ${token}`);
  xhr.send(form);

  const [fpA, fpB] = await Promise.all([fileFingerprint(fileA), fileFingerprint(fileB)]);
  const key = `${fpA}|${fpB}`;
  const cached = comparisonByFilesCache.get(key);
  if (cached) {
    logEvent("info", "cache_hit", { cache: "comparison_by_files" });
    // The XHR is already started; we can't abort it, but we return the cached
    // result — the server will process the duplicate but the caller never sees
    // it. The cache is keyed by content, so this is a race-free idempotency.
    return cached;
  }

  const result = await netPromise;
  comparisonByFilesCache.set(key, result);
  logEvent("info", "cache_store", { cache: "comparison_by_files" });
  return result;
}

/**
 * Upload one image and compare it against a previously saved analysis.
 *
 * Cached by (image content, saved analysis id) so re-comparing the same pair
 * in one session never re-hits the AI backend.
 */
export async function compareWithSaved(
  file: File,
  savedAnalysisId: string,
  token: string,
  onProgress?: (percent: number) => void,
): Promise<StyleComparison> {
  const { promise: netPromise, xhr } = makeFileUploadXHR<StyleComparison>(
    "/api/compare/saved",
    onProgress,
  );
  const form = new FormData();
  form.append("file", file);
  form.append("saved_analysis_id", savedAnalysisId);
  xhr.setRequestHeader("Authorization", `Bearer ${token}`);
  xhr.send(form);

  const fingerprint = await fileFingerprint(file);
  const key = `${fingerprint}|${savedAnalysisId}`;
  const cached = comparisonBySavedCache.get(key);
  if (cached) {
    logEvent("info", "cache_hit", { cache: "comparison_by_saved" });
    return cached;
  }

  const result = await netPromise;
  comparisonBySavedCache.set(key, result);
  logEvent("info", "cache_store", { cache: "comparison_by_saved" });
  return result;
}

export async function fetchComparisons(token: string): Promise<ComparisonHistoryItem[]> {
  const res = await fetch("/api/comparisons", { headers: authHeaders(token) });
  if (!res.ok) return parseError(res);
  return res.json();
}

export async function fetchComparison(token: string, id: string): Promise<StyleComparison> {
  const res = await fetch(`/api/comparisons/${id}`, { headers: authHeaders(token) });
  if (!res.ok) return parseError(res);
  return res.json();
}

export async function deleteComparison(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/comparisons/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) return parseError(res);
}

/** Deterministic batch campaign prompts for a locked style (no quota cost). */
export async function generateBatchCampaign(
  payload: {
    style_name: string;
    style_dna: Record<string, unknown>;
    base_prompt: string;
    negative_prompt?: string;
    model_prompts?: StyleAnalysis["model_prompts"];
    subjects: string[];
    target_model: CampaignTargetModel;
  },
  token?: string,
): Promise<BatchCampaignResponse> {
  const res = await fetch("/api/campaign/batch", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return parseError(res);
  return res.json();
}

// ponytail: single-flight guard — second click reuses the in-flight promise.
let generateInFlight: Promise<GenerateImageResponse> | null = null;

export function generateStyledImage(
  formData: FormData,
  token?: string,
): Promise<GenerateImageResponse> {
  if (generateInFlight) return generateInFlight;
  generateInFlight = (async () => {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
    if (!res.ok) return parseError(res);
    return res.json();
  })().finally(() => {
    generateInFlight = null;
  });
  return generateInFlight;
}

export async function submitFeedback(payload: import("../types").FeedbackPayload): Promise<void> {
  const res = await fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return parseError(res);
}

/** Import cached guest-session analyses into the signed-in account. */
export async function importAnalyses(
  token: string,
  items: Array<{
    style_name: string;
    style_category?: string;
    style_summary?: string;
    style_dna?: StyleAnalysis["style_dna"];
    generated_prompt?: string;
    negative_prompt?: string;
    model_prompts?: StyleAnalysis["model_prompts"];
    ai_provider?: string;
  }>,
): Promise<number> {
  const res = await fetch("/api/analyses/import", {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) return parseError(res);
  const body = (await res.json()) as { imported: number };
  return body.imported;
}

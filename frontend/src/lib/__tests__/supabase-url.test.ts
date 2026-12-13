import { describe, expect, it } from "vitest";
import { resolveSupabaseUrl } from "../supabase";

const ORIGIN = "https://styleprompt-ai.vercel.app";

describe("resolveSupabaseUrl", () => {
  it("rewrites a *.supabase.co URL to same-origin proxy in production", () => {
    expect(resolveSupabaseUrl("https://syjlpwwxfaiegddyesgv.supabase.co", true, ORIGIN)).toBe(
      `${ORIGIN}/supabase`,
    );
  });

  it("routes through proxy in production when URL is unset", () => {
    expect(resolveSupabaseUrl(undefined, true, ORIGIN)).toBe(`${ORIGIN}/supabase`);
  });

  it("keeps the direct URL in local dev", () => {
    expect(resolveSupabaseUrl("https://syjlpwwxfaiegddyesgv.supabase.co", false, ORIGIN)).toBe(
      "https://syjlpwwxfaiegddyesgv.supabase.co",
    );
  });

  it("falls back to placeholder in dev when URL is missing/invalid", () => {
    expect(resolveSupabaseUrl(undefined, false, ORIGIN)).toBe("https://placeholder.supabase.co");
    expect(resolveSupabaseUrl("https://YOUR-PROJECT.supabase.co", false, ORIGIN)).toBe(
      "https://placeholder.supabase.co",
    );
  });
});

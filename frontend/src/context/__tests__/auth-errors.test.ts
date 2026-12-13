import { describe, expect, it } from "vitest";
import { friendlyAuthError } from "../AuthContext";

describe("friendlyAuthError", () => {
  it("explains the 60s security cooldown instead of a raw rate-limit error", () => {
    const msg = friendlyAuthError("For security purposes, you can only request this after 50 seconds.");
    expect(msg).toContain("wait about 60 seconds");
    expect(msg).toContain("switch to Sign in");
  });

  it("steers duplicate registrations to sign in", () => {
    const msg = friendlyAuthError("User already registered");
    expect(msg).toContain("already exists");
    expect(msg).toContain("Switch to Sign in");
  });

  it("passes through no message as undefined", () => {
    expect(friendlyAuthError(null)).toBeUndefined();
    expect(friendlyAuthError(undefined)).toBeUndefined();
  });
});

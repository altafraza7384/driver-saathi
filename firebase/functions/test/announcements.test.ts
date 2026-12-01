import { describe, it, expect } from "vitest";
import { announcementMatchesAudience, extractFcmToken, chunkTokens, isSupportedPushEndpoint, MAX_PUSH_SUBSCRIPTIONS_PER_USER } from "../src/announcements";

describe("announcementMatchesAudience", () => {
  it("all reaches subscribers and non-subscribers", () => {
    expect(announcementMatchesAudience("all", "plan_1")).toBe(true);
    expect(announcementMatchesAudience("all", null)).toBe(true);
  });
  it("non_subscribers reaches only users without a plan", () => {
    expect(announcementMatchesAudience("non_subscribers", null)).toBe(true);
    expect(announcementMatchesAudience("non_subscribers", "")).toBe(true);
    expect(announcementMatchesAudience("non_subscribers", "plan_1")).toBe(false);
  });
  it("unknown audience matches nobody", () => {
    expect(announcementMatchesAudience("everyone", null)).toBe(false);
    expect(announcementMatchesAudience(undefined, null)).toBe(false);
  });
});

describe("extractFcmToken", () => {
  it("extracts fcm:// tokens and rejects web endpoints", () => {
    expect(extractFcmToken("fcm://abc123")).toBe("abc123");
    expect(extractFcmToken("https://fcm.googleapis.com/fcm/send/x")).toBe(null);
    expect(extractFcmToken("fcm://")).toBe(null);
    expect(extractFcmToken(null)).toBe(null);
  });
});

describe("chunkTokens", () => {
  it("chunks at the FCM batch limit", () => {
    expect(chunkTokens([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunkTokens([], 500)).toEqual([]);
  });
});

describe("isSupportedPushEndpoint (audit H-M6)", () => {
  it("accepts native fcm:// tokens", () => {
    expect(isSupportedPushEndpoint("fcm://tok123")).toBe(true);
  });
  it("accepts known web push service hosts", () => {
    expect(isSupportedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isSupportedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/xyz")).toBe(true);
    expect(isSupportedPushEndpoint("https://notify.windows.com/?token=abc")).toBe(true);
    expect(isSupportedPushEndpoint("https://web.push.apple.com/Qabc")).toBe(true);
  });
  it("rejects internal/private destinations", () => {
    expect(isSupportedPushEndpoint("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSupportedPushEndpoint("http://localhost:8080/admin")).toBe(false);
    expect(isSupportedPushEndpoint("https://192.168.1.1/")).toBe(false);
  });
  it("rejects lookalike hosts and protocol-relative URLs", () => {
    expect(isSupportedPushEndpoint("https://fcm.googleapis.com.evil.com/x")).toBe(false);
    expect(isSupportedPushEndpoint("//fcm.googleapis.com/x")).toBe(false);
    expect(isSupportedPushEndpoint("https://evil.com@fcm.googleapis.com/x")).toBe(false);
  });
  it("rejects non-https, empty, non-string and oversized endpoints", () => {
    expect(isSupportedPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
    expect(isSupportedPushEndpoint("")).toBe(false);
    expect(isSupportedPushEndpoint(null)).toBe(false);
    expect(isSupportedPushEndpoint(42)).toBe(false);
    expect(isSupportedPushEndpoint("https://fcm.googleapis.com/" + "a".repeat(1100))).toBe(false);
  });
  it("caps registrations per user far above any real device count", () => {
    expect(MAX_PUSH_SUBSCRIPTIONS_PER_USER).toBe(10);
  });
});

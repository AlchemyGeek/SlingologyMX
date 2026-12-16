import { describe, expect, it } from "vitest";
import { consentReturnPath, oauthReturnPath } from "./oauth-return-path";

describe("return path after sign-in", () => {
  it("keeps a same-site path with its query", () => {
    expect(oauthReturnPath("/.lovable/oauth/consent?authorization_id=abc")).toBe("/.lovable/oauth/consent?authorization_id=abc");
  });

  it("rejects addresses that leave the site", () => {
    for (const bad of ["https://evil.example/x", "//evil.example", "/\\evil.example/", "javascript:alert(1)", null, "/a\nb"]) {
      expect(oauthReturnPath(bad)).toBe("/");
    }
  });

  it("remembers only the connection approval screen", () => {
    expect(consentReturnPath("/.lovable/oauth/consent?authorization_id=abc")).toBe("/.lovable/oauth/consent?authorization_id=abc");
    expect(consentReturnPath("/dashboard")).toBeNull();
    expect(consentReturnPath("/.lovable/oauth/consent-evil")).toBeNull();
    expect(consentReturnPath("//evil.example/.lovable/oauth/consent")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { normalizeBridgeBaseUrl } from "./bridge";

describe("normalizeBridgeBaseUrl", () => {
  it("accepts HTTPS remote endpoints and strips a trailing slash", () => {
    expect(normalizeBridgeBaseUrl("https://node.example.org/")).toBe("https://node.example.org");
  });

  it("accepts HTTP only for loopback companions", () => {
    expect(normalizeBridgeBaseUrl("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
    expect(normalizeBridgeBaseUrl("http://localhost:8787")).toBe("http://localhost:8787");
  });

  it("rejects remote HTTP endpoints", () => {
    expect(() => normalizeBridgeBaseUrl("http://node.example.org")).toThrow(/HTTPS/);
  });

  it("rejects credentials, paths, queries and fragments", () => {
    expect(() => normalizeBridgeBaseUrl("https://user:secret@node.example.org")).toThrow(/credentials/);
    expect(() => normalizeBridgeBaseUrl("https://node.example.org/api")).toThrow(/without a path/);
    expect(() => normalizeBridgeBaseUrl("https://node.example.org?token=secret")).toThrow(/query strings/);
    expect(() => normalizeBridgeBaseUrl("https://node.example.org/#token")).toThrow(/fragments/);
  });
});

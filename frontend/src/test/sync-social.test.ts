import { describe, expect, it } from "vitest";
import { conversationId } from "@/lib/sync-social";

describe("conversationId", () => {
  it("is the same for both people and matches the server's format", () => {
    expect(conversationId("u_b", "u_a", "Tap repair")).toBe("c_u_a__u_b__tap-repair");
    expect(conversationId("u_a", "u_b", "Tap repair")).toBe(
      conversationId("u_b", "u_a", "Tap repair"),
    );
  });
  it("cleans the topic and falls back to chat", () => {
    expect(conversationId("a", "b", "  AC fix, 5 PM!! ")).toBe("c_a__b__ac-fix-5-pm");
    expect(conversationId("a", "b", "???")).toBe("c_a__b__chat");
    expect(conversationId("a", "b", "x".repeat(60)).endsWith("x".repeat(30))).toBe(true);
  });
});

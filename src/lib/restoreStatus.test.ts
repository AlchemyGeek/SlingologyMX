import { describe, it, expect } from "vitest";
import { notificationCompletionPatch, transactionStatusPatch } from "./restoreStatus";

describe("restore brings existing records up to date", () => {
  it("a Pending transaction already on the aircraft takes the backup's Posted status", () => {
    expect(transactionStatusPatch({ status: "Pending" }, { status: "Posted" })).toEqual({ status: "Posted" });
    expect(transactionStatusPatch({ status: "Pending" }, { status: "Skipped" })).toEqual({ status: "Skipped" });
  });

  it("a transaction already confirmed is never moved back to Pending or changed", () => {
    expect(transactionStatusPatch({ status: "Posted" }, { status: "Pending" })).toBeNull();
    expect(transactionStatusPatch({ status: "Posted" }, { status: "Voided" })).toBeNull();
    expect(transactionStatusPatch({ status: "Pending" }, { status: "Pending" })).toBeNull();
  });

  it("an open reminder completed in the backup becomes completed, keeping when it was done", () => {
    expect(notificationCompletionPatch({ is_completed: false }, { is_completed: true, completed_at: "2026-10-02T15:46:10Z" }))
      .toEqual({ is_completed: true, completed_at: "2026-10-02T15:46:10Z" });
  });

  it("a completed reminder is never reopened by an older backup", () => {
    expect(notificationCompletionPatch({ is_completed: true }, { is_completed: false })).toBeNull();
    expect(notificationCompletionPatch({ is_completed: false }, { is_completed: false })).toBeNull();
  });
});

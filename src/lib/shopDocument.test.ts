import { describe, it, expect } from "vitest";
import {
  buildThreads, canModifyComment, exportCommentsMarkdown, isUnassigned, parseSections,
  threadPlacement, threadsOrphanedBy, EDIT_WINDOW_MS, hasNewComments, type DocComment,
} from "./shopDocument";

const doc = "# Annual 2027\n\nIntro\n\n## Brakes\n\n- [ ] Replace pads\n\n## Links\n\n```\n## not a heading\n```\n\n#### Too deep\n\n## Brakes\n";

describe("new shop comment reminders", () => {
  it("does not notify without comments", () => {
    expect(hasNewComments({ last_comment_at: null, last_owner_seen_at: null })).toBe(false);
  });
  it("notifies for a document whose comments have never been seen", () => {
    expect(hasNewComments({ last_comment_at: "2026-12-24T00:00:00Z", last_owner_seen_at: null })).toBe(true);
  });
  it("clears after viewing and returns for a later comment", () => {
    const last_owner_seen_at = "2026-12-24T00:01:00Z";
    expect(hasNewComments({ last_comment_at: "2026-12-24T00:00:00Z", last_owner_seen_at })).toBe(false);
    expect(hasNewComments({ last_comment_at: last_owner_seen_at, last_owner_seen_at })).toBe(false);
    expect(hasNewComments({ last_comment_at: "2026-12-24T00:02:00Z", last_owner_seen_at })).toBe(true);
  });
  it("compares timestamps across timezone formats", () => {
    expect(hasNewComments({ last_comment_at: "2026-12-23T16:02:00-08:00", last_owner_seen_at: "2026-12-24T00:01:00Z" })).toBe(true);
  });
});

const comment = (over: Partial<DocComment>): DocComment => ({
  id: "c1", document_id: "d", section_id: null, section_heading: null, parent_id: null, reviewer_id: null,
  author_name: "Owner", body: "text", status: "open", resolution_note: null,
  created_at: "2026-12-01T10:00:00Z", edited_at: null, ...over,
});

describe("shop document sections", () => {
  it("makes headings 1–3 commentable, ignoring code blocks and deeper headings", () => {
    expect(parseSections(doc).map((s) => [s.id, s.level])).toEqual([
      ["annual-2027", 1], ["brakes", 2], ["links", 2], ["brakes-2", 2],
    ]);
  });

  it("keeps a heading's id when only the text under it changes", () => {
    const edited = doc.replace("Replace pads", "Replace pads and rotors");
    expect(parseSections(edited).map((s) => s.id)).toEqual(parseSections(doc).map((s) => s.id));
  });
});

describe("comments after the document changes", () => {
  const sections = parseSections(doc);

  it("treats whole-document and removed-heading threads as unassigned", () => {
    expect(threadPlacement(comment({ section_id: "brakes" }), sections)).toBe("section");
    expect(isUnassigned(comment({ section_id: "brakes" }), sections)).toBe(false);
    expect(threadPlacement(comment({ section_id: null }), sections)).toBe("whole");
    expect(threadPlacement(comment({ section_id: "tires" }), sections)).toBe("removed");
    expect(isUnassigned(comment({ section_id: "tires" }), sections)).toBe(true);
  });

  it("warns which commented headings a re-import would unpin, and only those", () => {
    const threads = [
      comment({ id: "a", section_id: "brakes" }), comment({ id: "b", section_id: "brakes" }),
      comment({ id: "c", section_id: "links" }), comment({ id: "d", section_id: null }),
      comment({ id: "e", section_id: "tires" }),
    ];
    const next = doc.replace("## Brakes\n\n- [ ]", "## Brake Inspection\n\n- [ ]").replace(/## Brakes\n$/, "");
    expect(threadsOrphanedBy(threads, doc, next)).toEqual([{ heading: "Brakes", threads: 2 }]);
    expect(threadsOrphanedBy(threads, doc, doc + "\n## New\n")).toEqual([]);
  });

  it("moves replies with their thread", () => {
    const threads = buildThreads([
      comment({ id: "root", section_id: "brakes" }),
      comment({ id: "r2", parent_id: "root", created_at: "2026-12-03T10:00:00Z" }),
      comment({ id: "r1", parent_id: "root", created_at: "2026-12-02T10:00:00Z" }),
    ]);
    expect(threads).toHaveLength(1);
    expect(threads[0].replies.map((r) => r.id)).toEqual(["r1", "r2"]);
  });
});

describe("who can change a comment", () => {
  const at = new Date("2026-12-01T10:00:00Z").getTime();
  it("lets an author edit their own comment for 15 minutes only", () => {
    const shop = { isOwner: false, reviewerId: "rv" };
    expect(canModifyComment(comment({ reviewer_id: "rv" }), shop, at + EDIT_WINDOW_MS - 1)).toBe(true);
    expect(canModifyComment(comment({ reviewer_id: "rv" }), shop, at + EDIT_WINDOW_MS)).toBe(false);
    expect(canModifyComment(comment({ reviewer_id: "other" }), shop, at)).toBe(false);
    expect(canModifyComment(comment({ reviewer_id: null }), shop, at)).toBe(false);
    expect(canModifyComment(comment({ reviewer_id: null }), { isOwner: true, reviewerId: null }, at)).toBe(true);
  });
});

describe("comment export", () => {
  it("groups by section and labels removed sections with their old heading", () => {
    const md = exportCommentsMarkdown("Annual", buildThreads([
      comment({ id: "a", section_id: "brakes", body: "Pads at 2mm" }),
      comment({ id: "b", section_id: "tires", section_heading: "Tires", body: "Worn", status: "resolved", resolution_note: "Replaced" }),
    ]), parseSections(doc));
    expect(md).toContain("## Brakes");
    expect(md).toContain("## Tires (section removed)");
    expect(md).toContain("_Resolution: Replaced_");
    expect(md.indexOf("## Brakes")).toBeLessThan(md.indexOf("## Tires"));
  });
});

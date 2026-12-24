// Pure helpers for shop documents: Markdown sections, comment threads, exports.
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { toString } from "mdast-util-to-string";

export const EDIT_WINDOW_MS = 15 * 60 * 1000;
export const MAX_COMMENT_LENGTH = 4000;
export const MAX_DOCUMENT_LENGTH = 200000;
export const WHOLE_DOC = "__whole__";

/** One unread badge per document, cleared by viewing rather than resolving comments. */
export const hasNewComments = (d: { last_comment_at: string | null; last_owner_seen_at: string | null }) =>
  !!d.last_comment_at && (!d.last_owner_seen_at || Date.parse(d.last_comment_at) > Date.parse(d.last_owner_seen_at));

export interface DocSection {
  /** Stable id made from the heading text, so comments survive edits and re-imports. */
  id: string;
  heading: string;
  level: number;
  /** 1-based line of the heading in the Markdown text. */
  line: number;
}

export interface DocComment {
  id: string;
  document_id: string;
  section_id: string | null;
  section_heading: string | null;
  parent_id: string | null;
  reviewer_id: string | null;
  author_name: string;
  body: string;
  status: "open" | "resolved";
  resolution_note: string | null;
  created_at: string;
  edited_at: string | null;
}

export type Thread = DocComment & { replies: DocComment[] };

export function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "section"
  );
}

/** Every level 1–3 heading in document order. Repeated headings get -2, -3… */
export function parseSections(markdown: string): DocSection[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown ?? "");
  const sections: DocSection[] = [];
  const used = new Set<string>();
  const walk = (node: any) => {
    if (node.type === "heading" && node.depth <= 3) {
      const heading = toString(node).replace(/\s+/g, " ").trim();
      const base = slugifyHeading(heading);
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      sections.push({ id, heading: heading || id, level: node.depth, line: node.position?.start?.line ?? 0 });
      return;
    }
    (node.children ?? []).forEach(walk);
  };
  walk(tree);
  return sections;
}

export function buildThreads(comments: DocComment[]): Thread[] {
  const roots = comments.filter((c) => !c.parent_id).map((c) => ({ ...c, replies: [] as DocComment[] }));
  const byId = new Map(roots.map((r) => [r.id, r]));
  comments.filter((c) => c.parent_id).forEach((c) => byId.get(c.parent_id!)?.replies.push(c));
  roots.forEach((r) => r.replies.sort((a, b) => a.created_at.localeCompare(b.created_at)));
  return roots.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export const sectionKey = (id: string | null) => id ?? WHOLE_DOC;

export type Placement = "section" | "whole" | "removed";

/** Where a thread sits: on a heading that exists, on the whole document, or on a heading that is gone. */
export function threadPlacement(thread: Pick<DocComment, "section_id">, sections: DocSection[]): Placement {
  if (!thread.section_id) return "whole";
  return sections.some((s) => s.id === thread.section_id) ? "section" : "removed";
}

/** Unassigned threads are the ones not pinned to a heading in the current text. */
export const isUnassigned = (thread: Pick<DocComment, "section_id">, sections: DocSection[]) =>
  threadPlacement(thread, sections) !== "section";

export interface OrphanedHeading {
  heading: string;
  threads: number;
}

/** Headings whose comment threads would lose their place if the text were replaced with `nextMarkdown`. */
export function threadsOrphanedBy(
  threads: Pick<DocComment, "section_id" | "section_heading">[],
  currentMarkdown: string,
  nextMarkdown: string,
): OrphanedHeading[] {
  const current = parseSections(currentMarkdown);
  const next = new Set(parseSections(nextMarkdown).map((s) => s.id));
  const lost = new Map<string, OrphanedHeading>();
  threads.forEach((t) => {
    if (!t.section_id || next.has(t.section_id)) return;
    const now = current.find((s) => s.id === t.section_id);
    if (!now) return; // already unassigned before this change
    const entry = lost.get(t.section_id) ?? { heading: now.heading, threads: 0 };
    entry.threads++;
    lost.set(t.section_id, entry);
  });
  return [...lost.values()];
}

export function canModifyComment(
  comment: Pick<DocComment, "reviewer_id" | "created_at">,
  me: { isOwner: boolean; reviewerId: string | null },
  now = Date.now(),
): boolean {
  const own = me.isOwner ? comment.reviewer_id === null : comment.reviewer_id === me.reviewerId;
  return own && now - new Date(comment.created_at).getTime() < EDIT_WINDOW_MS;
}

/** Comments as Markdown, grouped by section in document order; unassigned groups come last. */
export function exportCommentsMarkdown(title: string, threads: Thread[], sections: DocSection[]): string {
  const day = (iso: string) => iso.slice(0, 10);
  const groups = new Map<string, Thread[]>();
  threads.forEach((t) => {
    const k = sectionKey(t.section_id);
    groups.set(k, [...(groups.get(k) ?? []), t]);
  });
  const order = [WHOLE_DOC, ...sections.map((s) => s.id)];
  const keys = [...order.filter((k) => groups.has(k)), ...[...groups.keys()].filter((k) => !order.includes(k))];
  const lines = [`# ${title} — comments`, ""];
  keys.forEach((k) => {
    const list = groups.get(k)!;
    const section = sections.find((s) => s.id === k);
    const name =
      k === WHOLE_DOC ? "Whole document" : section ? section.heading : `${list[0].section_heading ?? k} (section removed)`;
    lines.push(`## ${name}`, "");
    list
      .slice()
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .forEach((t) => {
        lines.push(`### ${t.author_name} · ${day(t.created_at)} · ${t.status}`, "", t.body, "");
        if (t.resolution_note) lines.push(`_Resolution: ${t.resolution_note}_`, "");
        t.replies.forEach((r) => {
          lines.push(`> **${r.author_name}** · ${day(r.created_at)}`, ">");
          r.body.split("\n").forEach((l) => lines.push(`> ${l}`));
          lines.push("");
        });
      });
  });
  return lines.join("\n");
}

export function documentTemplate(title: string): string {
  return `# ${title}\n\n## Notes\n\n\n## Tasks\n\n- [ ] \n\n## Links\n\n`;
}

export function fileSafeName(title: string): string {
  return title.trim().replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "document";
}

export function downloadText(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

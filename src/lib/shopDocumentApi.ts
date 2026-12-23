import { supabase } from "@/integrations/supabase/client";
import type { DocComment } from "./shopDocument";

export const COMMENT_COLS =
  "id,document_id,section_id,section_heading,parent_id,reviewer_id,author_name,body,status,resolution_note,created_at,edited_at";

export interface ShopDocument {
  id: string;
  maintenance_log_id: string;
  aircraft_id: string;
  title: string;
  content: string;
  share_token: string;
  share_enabled: boolean;
  last_comment_at: string | null;
  last_owner_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShopReviewer {
  id: string;
  name: string;
  email: string;
  first_seen_at: string;
  last_seen_at: string;
}

export interface PostInput {
  body: string;
  sectionId: string | null;
  sectionHeading: string | null;
  parentId?: string | null;
}

/** What the comments panel can do; the owner and the shop reach the same comments by different routes. */
export interface CommentActions {
  post(input: PostInput): Promise<void>;
  edit(commentId: string, body: string): Promise<void>;
  remove(commentId: string): Promise<void>;
  resolve(commentId: string, status: "open" | "resolved", note: string | null): Promise<void>;
  /** Owner only: pin a thread and its replies to another heading, or to the whole document. */
  move?(commentId: string, sectionId: string | null, sectionHeading: string | null): Promise<void>;
}

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export const shareUrl = (token: string) => `${window.location.origin}/shop/${token}`;
export const newShareToken = () => crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");

export const hasNewComments = (d: Pick<ShopDocument, "last_comment_at" | "last_owner_seen_at">) =>
  !!d.last_comment_at && (!d.last_owner_seen_at || d.last_comment_at > d.last_owner_seen_at);

// ---- Owner (signed in; row-level rules keep this to their own records) ----

export async function listShopDocuments(maintenanceLogId: string) {
  const { data, error } = await supabase
    .from("maintenance_documents")
    .select("*")
    .eq("maintenance_log_id", maintenanceLogId)
    .order("created_at")
    .order("id");
  fail(error);
  const docs = (data ?? []) as ShopDocument[];
  const openCounts: Record<string, number> = {};
  if (docs.length) {
    const { data: open, error: countError } = await supabase
      .from("maintenance_document_comments")
      .select("document_id")
      .in("document_id", docs.map((d) => d.id))
      .is("parent_id", null)
      .eq("status", "open")
      .limit(5000);
    fail(countError);
    (open ?? []).forEach((c) => { openCounts[c.document_id] = (openCounts[c.document_id] ?? 0) + 1; });
  }
  return { docs, openCounts };
}

export async function createShopDocument(input: {
  userId: string; aircraftId: string; maintenanceLogId: string; title: string; content: string;
}) {
  const { data, error } = await supabase
    .from("maintenance_documents")
    .insert({
      user_id: input.userId, aircraft_id: input.aircraftId, maintenance_log_id: input.maintenanceLogId,
      title: input.title, content: input.content,
    })
    .select("*")
    .single();
  fail(error);
  return data as ShopDocument;
}

export async function getShopDocument(id: string) {
  const [doc, comments, reviewers] = await Promise.all([
    supabase.from("maintenance_documents").select("*").eq("id", id).maybeSingle(),
    supabase.from("maintenance_document_comments").select(COMMENT_COLS).eq("document_id", id).order("created_at").order("id").limit(2000),
    supabase.from("maintenance_document_reviewers").select("id,name,email,first_seen_at,last_seen_at").eq("document_id", id).order("first_seen_at"),
  ]);
  fail(doc.error); fail(comments.error); fail(reviewers.error);
  if (!doc.data) throw new Error("Document not found");
  return {
    document: doc.data as ShopDocument,
    comments: (comments.data ?? []) as DocComment[],
    reviewers: (reviewers.data ?? []) as ShopReviewer[],
  };
}

export async function updateShopDocument(id: string, patch: Partial<Pick<ShopDocument, "title" | "content" | "share_enabled" | "share_token" | "last_owner_seen_at">>) {
  const { error } = await supabase.from("maintenance_documents").update(patch).eq("id", id);
  fail(error);
}

export async function deleteShopDocument(id: string) {
  const { error } = await supabase.from("maintenance_documents").delete().eq("id", id);
  fail(error);
}

export function ownerActions(documentId: string, authorName: string): CommentActions {
  const comments = () => supabase.from("maintenance_document_comments");
  return {
    async post({ body, sectionId, sectionHeading, parentId }) {
      let section = { section_id: sectionId, section_heading: sectionId ? sectionHeading : null };
      if (parentId) {
        const { data: parent, error } = await comments().select("section_id,section_heading").eq("id", parentId).single();
        fail(error);
        section = parent!;
      }
      // user_id and aircraft_id are filled in from the document by the database.
      const { error } = await comments().insert({
        document_id: documentId, parent_id: parentId ?? null, author_name: authorName, body, ...section,
      } as any);
      fail(error);
    },
    async edit(commentId, body) {
      const { error } = await comments().update({ body, edited_at: new Date().toISOString() }).eq("id", commentId);
      fail(error);
    },
    async remove(commentId) {
      const { error } = await comments().delete().eq("id", commentId);
      fail(error);
    },
    async resolve(commentId, status, note) {
      const { error } = await comments()
        .update({ status, resolution_note: status === "resolved" ? note || null : null })
        .eq("id", commentId);
      fail(error);
    },
    async move(commentId, sectionId, sectionHeading) {
      const { error } = await comments()
        .update({ section_id: sectionId, section_heading: sectionId ? sectionHeading : null })
        .eq("document_id", documentId)
        .or(`id.eq.${commentId},parent_id.eq.${commentId}`);
      fail(error);
    },
  };
}

// ---- Undo support when a maintenance record is deleted ----

export interface ShopDocumentsSnapshot { documents: any[]; reviewers: any[]; comments: any[] }

export async function snapshotShopDocuments(maintenanceLogId: string): Promise<ShopDocumentsSnapshot> {
  const { data: documents } = await supabase.from("maintenance_documents").select("*").eq("maintenance_log_id", maintenanceLogId);
  const ids = (documents ?? []).map((d) => d.id);
  if (!ids.length) return { documents: [], reviewers: [], comments: [] };
  const [reviewers, comments] = await Promise.all([
    supabase.from("maintenance_document_reviewers").select("*").in("document_id", ids),
    supabase.from("maintenance_document_comments").select("*").in("document_id", ids).limit(10000),
  ]);
  return { documents: documents ?? [], reviewers: reviewers.data ?? [], comments: comments.data ?? [] };
}

export async function restoreShopDocuments(snapshot: ShopDocumentsSnapshot) {
  if (!snapshot.documents.length) return;
  fail((await supabase.from("maintenance_documents").insert(snapshot.documents)).error);
  if (snapshot.reviewers.length) fail((await supabase.from("maintenance_document_reviewers").insert(snapshot.reviewers)).error);
  const roots = snapshot.comments.filter((c) => !c.parent_id);
  const replies = snapshot.comments.filter((c) => c.parent_id);
  if (roots.length) fail((await supabase.from("maintenance_document_comments").insert(roots)).error);
  if (replies.length) fail((await supabase.from("maintenance_document_comments").insert(replies)).error);
}

// ---- Shop (no account; the share link plus a per-device token) ----

const deviceKey = (token: string) => `mx-shop-device-${token}`;
// Kept in memory as well, so the page still works where browser storage is blocked.
const memoryDevices = new Map<string, string>();
export const getDeviceToken = (token: string) => {
  try { return localStorage.getItem(deviceKey(token)) ?? memoryDevices.get(token) ?? null; } catch { return memoryDevices.get(token) ?? null; }
};
export const setDeviceToken = (token: string, value: string) => {
  memoryDevices.set(token, value);
  try { localStorage.setItem(deviceKey(token), value); } catch { /* asks again next visit */ }
};

export class ShopLinkError extends Error {
  constructor(message: string, public status: number, public data: any = {}) { super(message); }
}

export async function shopCall<T = any>(token: string, action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("shop-document", {
    body: { action, token, deviceToken: getDeviceToken(token), ...payload },
  });
  if (error) {
    let extra: any = {};
    const status = (error as any).context?.status ?? 500;
    try { extra = await (error as any).context?.json(); } catch { /* no body */ }
    throw new ShopLinkError(extra?.error ?? "Could not reach the document. Please try again.", status, extra);
  }
  return data as T;
}

export interface ShopSession {
  document: { title: string; content: string; updated_at: string };
  comments: DocComment[];
  me: { isOwner: false; name: string; reviewerId: string };
}

export function shopActions(token: string): CommentActions {
  return {
    async post(input) { await shopCall(token, "post", { ...input }); },
    async edit(commentId, body) { await shopCall(token, "edit", { commentId, body }); },
    async remove(commentId) { await shopCall(token, "delete", { commentId }); },
    async resolve(commentId, status, note) { await shopCall(token, "resolve", { commentId, status, note }); },
  };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

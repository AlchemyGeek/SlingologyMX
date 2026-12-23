// Public endpoint behind a shop document's share link. The only caller identity is the
// link token plus a per-device token issued at registration; it returns one document
// and its comments and nothing else about the aircraft or its owner.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const EDIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_REVIEWERS = 50;
const MAX_COMMENTS = 2000;
const MAX_DEVICES = 20;
const COMMENT_COLS =
  "id,document_id,section_id,section_heading,parent_id,reviewer_id,author_name,body,status,resolution_note,created_at,edited_at";
const INVALID_LINK = "This link is invalid or has been turned off.";

const token = z.string().min(32).max(128).regex(/^[a-z0-9]+$/i);
const deviceToken = z.string().min(32).max(128).optional().nullable();
const uuid = z.string().uuid();
const body = z.string().trim().min(1).max(4000);

const Request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("register"), token, name: z.string().trim().min(1).max(100), email: z.string().trim().toLowerCase().email().max(255) }),
  z.object({ action: z.literal("session"), token, deviceToken }),
  z.object({
    action: z.literal("post"), token, deviceToken, body,
    sectionId: z.string().min(1).max(200).nullable().optional(),
    sectionHeading: z.string().max(300).nullable().optional(),
    parentId: uuid.nullable().optional(),
  }),
  z.object({ action: z.literal("edit"), token, deviceToken, commentId: uuid, body }),
  z.object({ action: z.literal("delete"), token, deviceToken, commentId: uuid }),
  z.object({
    action: z.literal("resolve"), token, deviceToken, commentId: uuid,
    status: z.enum(["open", "resolved"]), note: z.string().trim().max(2000).nullable().optional(),
  }),
]);

const json = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function sha256(input: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function findDocument(shareToken: string) {
  const { data } = await admin.from("maintenance_documents")
    .select("id,title,content,updated_at")
    .eq("share_token", shareToken).eq("share_enabled", true).maybeSingle();
  return data;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const parsed = Request.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request", fields: parsed.error.flatten().fieldErrors }, 400);
    const p = parsed.data;

    const doc = await findDocument(p.token);
    if (!doc) return json({ error: INVALID_LINK }, 404);

    if (p.action === "register") {
      const issued = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      const hash = await sha256(issued);
      const { data: existing } = await admin.from("maintenance_document_reviewers")
        .select("id,device_token_hashes").eq("document_id", doc.id).eq("email", p.email).maybeSingle();
      if (existing) {
        const hashes = [...existing.device_token_hashes, hash].slice(-MAX_DEVICES);
        const { error } = await admin.from("maintenance_document_reviewers")
          .update({ device_token_hashes: hashes, last_seen_at: new Date().toISOString() }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { count } = await admin.from("maintenance_document_reviewers")
          .select("id", { count: "exact", head: true }).eq("document_id", doc.id);
        if ((count ?? 0) >= MAX_REVIEWERS) return json({ error: "This document has reached its limit of reviewers." }, 403);
        const { error } = await admin.from("maintenance_document_reviewers")
          .insert({ document_id: doc.id, name: p.name, email: p.email, device_token_hashes: [hash] });
        if (error) throw error;
      }
      return json({ deviceToken: issued });
    }

    // Everything else needs a registered device for this document.
    const needsRegistration = () => json({ error: "register", title: doc.title }, 401);
    if (!p.deviceToken) return needsRegistration();
    const { data: reviewer } = await admin.from("maintenance_document_reviewers")
      .select("id,name").eq("document_id", doc.id).contains("device_token_hashes", [await sha256(p.deviceToken)]).maybeSingle();
    if (!reviewer) return needsRegistration();

    const ownComment = async (commentId: string) => {
      const { data: c } = await admin.from("maintenance_document_comments")
        .select("id,reviewer_id,created_at,parent_id").eq("id", commentId).eq("document_id", doc.id).maybeSingle();
      if (!c) return null;
      const editable = c.reviewer_id === reviewer.id && Date.now() - new Date(c.created_at).getTime() < EDIT_WINDOW_MS;
      return { ...c, editable };
    };

    if (p.action === "session") {
      await admin.from("maintenance_document_reviewers").update({ last_seen_at: new Date().toISOString() }).eq("id", reviewer.id);
      const { data: comments, error } = await admin.from("maintenance_document_comments")
        .select(COMMENT_COLS).eq("document_id", doc.id).order("created_at").order("id").limit(MAX_COMMENTS);
      if (error) throw error;
      return json({
        document: { title: doc.title, content: doc.content, updated_at: doc.updated_at },
        comments: comments ?? [],
        me: { isOwner: false, name: reviewer.name, reviewerId: reviewer.id },
      });
    }

    if (p.action === "post") {
      const { count } = await admin.from("maintenance_document_comments")
        .select("id", { count: "exact", head: true }).eq("document_id", doc.id);
      if ((count ?? 0) >= MAX_COMMENTS) return json({ error: "This document has reached its comment limit." }, 403);
      let sectionId = p.sectionId ?? null;
      let sectionHeading = sectionId ? p.sectionHeading ?? null : null;
      let parentId: string | null = null;
      if (p.parentId) {
        const { data: parent } = await admin.from("maintenance_document_comments")
          .select("id,parent_id,section_id,section_heading").eq("id", p.parentId).eq("document_id", doc.id).maybeSingle();
        if (!parent || parent.parent_id) return json({ error: "Cannot reply to that comment." }, 400);
        parentId = parent.id; sectionId = parent.section_id; sectionHeading = parent.section_heading;
      }
      const { data: row, error } = await admin.from("maintenance_document_comments").insert({
        document_id: doc.id, section_id: sectionId, section_heading: sectionHeading, parent_id: parentId,
        reviewer_id: reviewer.id, author_name: reviewer.name, body: p.body,
      }).select(COMMENT_COLS).single();
      if (error) throw error;
      await admin.from("maintenance_documents").update({ last_comment_at: new Date().toISOString() }).eq("id", doc.id);
      return json({ comment: row });
    }

    if (p.action === "edit") {
      const c = await ownComment(p.commentId);
      if (!c?.editable) return json({ error: "You can only edit your own comments within 15 minutes." }, 403);
      const { data: row, error } = await admin.from("maintenance_document_comments")
        .update({ body: p.body, edited_at: new Date().toISOString() }).eq("id", c.id).select(COMMENT_COLS).single();
      if (error) throw error;
      return json({ comment: row });
    }

    if (p.action === "delete") {
      const c = await ownComment(p.commentId);
      if (!c?.editable) return json({ error: "You can only delete your own comments within 15 minutes." }, 403);
      // A thread others have answered stays, so their replies are not removed with it.
      if (!c.parent_id) {
        const { count } = await admin.from("maintenance_document_comments")
          .select("id", { count: "exact", head: true }).eq("parent_id", c.id).neq("reviewer_id", reviewer.id);
        const { count: ownerReplies } = await admin.from("maintenance_document_comments")
          .select("id", { count: "exact", head: true }).eq("parent_id", c.id).is("reviewer_id", null);
        if ((count ?? 0) + (ownerReplies ?? 0) > 0) return json({ error: "This comment already has replies and cannot be deleted." }, 403);
      }
      const { error } = await admin.from("maintenance_document_comments").delete().eq("id", c.id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (p.action === "resolve") {
      const note = p.status === "resolved" && p.note ? p.note : null;
      const { data: row, error } = await admin.from("maintenance_document_comments")
        .update({ status: p.status, resolution_note: note })
        .eq("id", p.commentId).eq("document_id", doc.id).is("parent_id", null).select(COMMENT_COLS).maybeSingle();
      if (error) throw error;
      if (!row) return json({ error: "Comment not found." }, 404);
      await admin.from("maintenance_documents").update({ last_comment_at: new Date().toISOString() }).eq("id", doc.id);
      return json({ comment: row });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("shop-document error", e);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});

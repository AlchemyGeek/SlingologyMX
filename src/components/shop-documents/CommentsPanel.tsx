import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Check, CornerDownRight, MoveRight, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  canModifyComment, isUnassigned, sectionKey, threadPlacement, MAX_COMMENT_LENGTH, WHOLE_DOC,
  type DocComment, type DocSection, type Thread,
} from "@/lib/shopDocument";
import type { CommentActions } from "@/lib/shopDocumentApi";

export interface Me { isOwner: boolean; reviewerId: string | null }
export type PanelFilter = "section" | "open" | "unassigned" | "all";

interface Props {
  threads: Thread[];
  sections: DocSection[];
  me: Me;
  actions: CommentActions;
  /** Section the composer and the "This section" view use; WHOLE_DOC for the whole document. */
  selected: string;
  onSelect: (key: string) => void;
  filter: PanelFilter;
  onFilterChange: (f: PanelFilter) => void;
  onChanged: () => Promise<unknown> | void;
}

export function CommentsPanel({ threads, sections, me, actions, selected, onSelect, filter, onFilterChange, onChanged }: Props) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const removedKeys = useMemo(() => {
    const seen = new Map<string, string>();
    threads.forEach((t) => {
      if (threadPlacement(t, sections) === "removed") seen.set(t.section_id!, t.section_heading ?? t.section_id!);
    });
    return [...seen.entries()];
  }, [threads, sections]);

  const sectionName = (key: string) => {
    if (key === WHOLE_DOC) return "Whole document";
    return sections.find((s) => s.id === key)?.heading ?? removedKeys.find(([k]) => k === key)?.[1] ?? key;
  };
  const selectedIsLive = selected === WHOLE_DOC || sections.some((s) => s.id === selected);
  const unassignedCount = threads.filter((t) => isUnassigned(t, sections)).length;

  const visible = threads.filter((t) =>
    filter === "section" ? sectionKey(t.section_id) === selected
      : filter === "open" ? t.status === "open"
        : filter === "unassigned" ? isUnassigned(t, sections)
          : true);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      await onChanged();
      return true;
    } catch (e: any) {
      toast.error(e?.message ?? "That did not work. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const post = async () => {
    const body = draft.trim();
    if (!body) return;
    const sectionId = selected === WHOLE_DOC ? null : selected;
    if (await run(() => actions.post({ body, sectionId, sectionHeading: sectionId ? sectionName(selected) : null }))) setDraft("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-2 border-b p-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Which comments to show">
          {([
            ["section", "This section"],
            ["open", "All open"],
            ["unassigned", `Unassigned${unassignedCount ? ` (${unassignedCount})` : ""}`],
            ["all", "All"],
          ] as [PanelFilter, string][]).map(([key, label]) => (
            <Button key={key} size="sm" variant={filter === key ? "default" : "outline"} onClick={() => onFilterChange(key)}>
              {label}
            </Button>
          ))}
        </div>
        {filter === "section" && (
          <Select value={selected} onValueChange={onSelect}>
            <SelectTrigger aria-label="Section"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={WHOLE_DOC}>Whole document</SelectItem>
              {sections.map((s) => (
                <SelectItem key={s.id} value={s.id}>{"\u00A0".repeat((s.level - 1) * 2)}{s.heading}</SelectItem>
              ))}
              {removedKeys.map(([key, heading]) => (
                <SelectItem key={key} value={key}>{heading} (section removed)</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {filter === "unassigned" && (
          <p className="text-xs text-muted-foreground">
            Comments on the whole document, or on a heading that was renamed or removed.
            {me.isOwner && " Use Move to pin one to a current section."}
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {visible.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {filter === "section" ? "No comments here yet." : "No comments to show."}
          </p>
        )}
        {visible.map((t) => (
          <ThreadCard
            key={t.id} thread={t} sections={sections} me={me} actions={actions} busy={busy} run={run}
            showSection={filter !== "section"} sectionName={sectionName}
            onJump={() => { onSelect(sectionKey(t.section_id)); onFilterChange("section"); }}
          />
        ))}
      </div>

      {filter === "section" && (
        <div className="space-y-2 border-t p-3">
          {selectedIsLive ? (
            <>
              <Textarea
                value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={MAX_COMMENT_LENGTH}
                placeholder={`Comment on ${sectionName(selected)}…`} aria-label="New comment"
              />
              <div className="flex justify-end">
                <Button size="sm" onClick={post} disabled={busy || !draft.trim()}>Add comment</Button>
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">This section is no longer in the document. You can still reply to its comments.</p>
          )}
        </div>
      )}
    </div>
  );
}

interface ThreadProps {
  thread: Thread;
  sections: DocSection[];
  me: Me;
  actions: CommentActions;
  busy: boolean;
  run: (work: () => Promise<void>) => Promise<boolean>;
  showSection: boolean;
  sectionName: (key: string) => string;
  onJump: () => void;
}

function ThreadCard({ thread, sections, me, actions, busy, run, showSection, sectionName, onJump }: ThreadProps) {
  const [mode, setMode] = useState<"idle" | "reply" | "resolve" | "move">("idle");
  const [text, setText] = useState("");
  const placement = threadPlacement(thread, sections);
  const close = () => { setMode("idle"); setText(""); };

  return (
    <article className={`rounded-md border bg-card p-3 text-sm ${thread.status === "resolved" ? "opacity-75" : ""}`} aria-label={`Comment by ${thread.author_name}`}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {thread.status === "resolved" && <Badge variant="secondary">Resolved</Badge>}
        {placement !== "section" && <Badge variant="outline">Unassigned</Badge>}
        {(showSection || placement === "removed") && (
          <button type="button" onClick={onJump} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
            {placement === "removed" ? `${thread.section_heading ?? thread.section_id} (section removed)` : sectionName(sectionKey(thread.section_id))}
          </button>
        )}
      </div>

      <CommentBody comment={thread} me={me} actions={actions} busy={busy} run={run} />

      {thread.resolution_note && (
        <p className="mt-2 rounded bg-muted px-2 py-1 text-xs"><span className="font-medium">Resolution:</span> {thread.resolution_note}</p>
      )}

      {thread.replies.length > 0 && (
        <div className="mt-3 space-y-3 border-l-2 pl-3">
          {thread.replies.map((r) => <CommentBody key={r.id} comment={r} me={me} actions={actions} busy={busy} run={run} />)}
        </div>
      )}

      {mode === "idle" && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setMode("reply")}><CornerDownRight className="mr-1 h-3.5 w-3.5" />Reply</Button>
          {thread.status === "open" ? (
            <Button size="sm" variant="ghost" onClick={() => setMode("resolve")}><Check className="mr-1 h-3.5 w-3.5" />Resolve</Button>
          ) : (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => actions.resolve(thread.id, "open", null))}>
              <RotateCcw className="mr-1 h-3.5 w-3.5" />Reopen
            </Button>
          )}
          {actions.move && (
            <Button size="sm" variant="ghost" onClick={() => setMode("move")}><MoveRight className="mr-1 h-3.5 w-3.5" />Move</Button>
          )}
        </div>
      )}

      {mode === "reply" && (
        <div className="mt-3 space-y-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={MAX_COMMENT_LENGTH} placeholder="Write a reply…" aria-label="Reply" autoFocus />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={close}>Cancel</Button>
            <Button size="sm" disabled={busy || !text.trim()} onClick={async () => {
              if (await run(() => actions.post({ body: text.trim(), sectionId: thread.section_id, sectionHeading: thread.section_heading, parentId: thread.id }))) close();
            }}>Reply</Button>
          </div>
        </div>
      )}

      {mode === "resolve" && (
        <div className="mt-3 space-y-2">
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Resolution note (optional)" aria-label="Resolution note" autoFocus />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={close}>Cancel</Button>
            <Button size="sm" disabled={busy} onClick={async () => {
              if (await run(() => actions.resolve(thread.id, "resolved", text.trim() || null))) close();
            }}>Mark resolved</Button>
          </div>
        </div>
      )}

      {mode === "move" && actions.move && (
        <div className="mt-3 space-y-2">
          <Select onValueChange={async (key) => {
            const sectionId = key === WHOLE_DOC ? null : key;
            const heading = sections.find((s) => s.id === key)?.heading ?? null;
            if (await run(() => actions.move!(thread.id, sectionId, heading))) { toast.success(`Moved to ${sectionId ? heading : "Whole document"}`); close(); }
          }}>
            <SelectTrigger aria-label="Move to section"><SelectValue placeholder="Move to section…" /></SelectTrigger>
            <SelectContent>
              {thread.section_id !== null && <SelectItem value={WHOLE_DOC}>Whole document</SelectItem>}
              {sections.filter((s) => s.id !== thread.section_id).map((s) => (
                <SelectItem key={s.id} value={s.id}>{"\u00A0".repeat((s.level - 1) * 2)}{s.heading}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex justify-end"><Button size="sm" variant="ghost" onClick={close}>Cancel</Button></div>
        </div>
      )}
    </article>
  );
}

function CommentBody({ comment, me, actions, busy, run }: {
  comment: DocComment; me: Me; actions: CommentActions; busy: boolean; run: (work: () => Promise<void>) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.body);
  const canEdit = canModifyComment(comment, me);
  // The owner can remove any comment on their own document; the shop only its own, briefly.
  const canDelete = me.isOwner || canEdit;

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{comment.author_name}</span>
        {comment.reviewer_id === null && <Badge variant="outline" className="px-1.5 py-0 text-[10px]">Owner</Badge>}
        <time className="text-xs text-muted-foreground" dateTime={comment.created_at}>
          {format(new Date(comment.created_at), "MMM d, yyyy h:mm a")}{comment.edited_at ? " · edited" : ""}
        </time>
        <span className="ml-auto flex gap-0.5">
          {canEdit && !editing && (
            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Edit comment" onClick={() => { setText(comment.body); setEditing(true); }}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
          {canDelete && !editing && (
            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Delete comment" disabled={busy}
              onClick={() => { if (window.confirm(comment.parent_id ? "Delete this reply?" : "Delete this comment and its replies?")) run(() => actions.remove(comment.id)); }}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </span>
      </div>
      {editing ? (
        <div className="mt-1 space-y-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={MAX_COMMENT_LENGTH} aria-label="Edit comment text" autoFocus />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" disabled={busy || !text.trim()} onClick={async () => { if (await run(() => actions.edit(comment.id, text.trim()))) setEditing(false); }}>Save</Button>
          </div>
        </div>
      ) : (
        <p className="mt-1 whitespace-pre-wrap break-words">{comment.body}</p>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Copy, Download, ExternalLink, FileUp, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  buildThreads, downloadText, exportCommentsMarkdown, fileSafeName, parseSections, threadsOrphanedBy,
  MAX_DOCUMENT_LENGTH, type OrphanedHeading,
} from "@/lib/shopDocument";
import {
  copyText, deleteShopDocument, getShopDocument, newShareToken, ownerActions, shareUrl, updateShopDocument,
} from "@/lib/shopDocumentApi";
import { MarkdownDocument } from "./MarkdownDocument";
import { ShopDocumentViewer } from "./ShopDocumentViewer";
import { VisualMarkdownEditor } from "./VisualMarkdownEditor";

interface Props {
  documentId: string;
  ownerName: string;
  onClose: () => void;
  /** Called after anything that changes what the list on the maintenance record shows. */
  onListChanged: () => void;
}

export function ShopDocumentDialog({ documentId, ownerName, onClose, onListChanged }: Props) {
  const queryClient = useQueryClient();
  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["shop-document", documentId],
    queryFn: () => getShopDocument(documentId),
  });
  const doc = data?.document;
  const [tab, setTab] = useState("review");
  const [editMode, setEditMode] = useState<"visual" | "markdown">("visual");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [orphans, setOrphans] = useState<OrphanedHeading[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadedFor = useRef<string | null>(null);

  // Load the editor once per document, and note that the owner has now seen its comments.
  useEffect(() => {
    if (!doc || loadedFor.current === doc.id) return;
    loadedFor.current = doc.id;
    setTitle(doc.title);
    setContent(doc.content);
    updateShopDocument(doc.id, { last_owner_seen_at: new Date().toISOString() }).then(() => {
      queryClient.invalidateQueries({ queryKey: ["shop-comment-reminders"] });
      onListChanged();
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  const actions = useMemo(() => ownerActions(documentId, ownerName), [documentId, ownerName]);
  const dirty = !!doc && (title !== doc.title || content !== doc.content);
  const previewSections = useMemo(() => parseSections(content), [content]);

  const refresh = async () => { await refetch(); onListChanged(); };

  const requestClose = () => {
    if (dirty && !window.confirm("You have changes that are not saved. Close anyway?")) return;
    onClose();
  };

  const save = async (confirmed = false) => {
    if (!doc) return;
    if (!title.trim()) { toast.error("Give the document a title."); return; }
    if (content.length > MAX_DOCUMENT_LENGTH) { toast.error("That document is too large. Shorten it before saving."); return; }
    if (!confirmed) {
      const lost = threadsOrphanedBy(buildThreads(data!.comments), doc.content, content);
      if (lost.length) { setOrphans(lost); return; }
    }
    setSaving(true);
    try {
      await updateShopDocument(doc.id, { title: title.trim(), content });
      setTitle(title.trim());
      await refresh();
      toast.success("Document saved");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save the document");
    } finally {
      setSaving(false);
      setOrphans(null);
    }
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    if (text.length > MAX_DOCUMENT_LENGTH) { toast.error("That file is too large for a shop document."); return; }
    setContent(text);
    toast.success("File loaded into the editor. Review it, then Save.");
    if (fileRef.current) fileRef.current.value = "";
  };

  const share = async (patch: { share_enabled?: boolean; share_token?: string }) => {
    try {
      await updateShopDocument(documentId, patch);
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Could not update sharing");
    }
  };

  const remove = async () => {
    if (!window.confirm("Delete this document and all of its comments? This cannot be undone.")) return;
    try {
      await deleteShopDocument(documentId);
      onListChanged();
      onClose();
      toast.success("Document deleted");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not delete the document");
    }
  };

  const link = doc ? shareUrl(doc.share_token) : "";
  const threads = data ? buildThreads(data.comments) : [];

  return (
    <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
      <DialogContent className="flex h-[92dvh] max-h-[92dvh] w-[calc(100vw-1rem)] max-w-6xl flex-col gap-0 p-0">
        <DialogHeader className="border-b px-4 py-3 pr-12 text-left">
          <DialogTitle className="truncate">{doc?.title ?? "Shop document"}</DialogTitle>
          <DialogDescription>
            {doc ? (doc.share_enabled ? "Shared with a link" : "Private — not shared") : "Loading…"}
          </DialogDescription>
        </DialogHeader>

        {isLoading && <p className="p-6 text-muted-foreground">Loading…</p>}
        {error && <p className="p-6 text-destructive">Could not load this document. {(error as Error).message}</p>}

        {doc && data && (
          <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
            <div className="mx-4 mt-3 flex items-center justify-between gap-2">
              <TabsList>
                <TabsTrigger value="review">Review</TabsTrigger>
                <TabsTrigger value="edit">Edit{dirty ? " •" : ""}</TabsTrigger>
                <TabsTrigger value="share">Share</TabsTrigger>
              </TabsList>
              <Button variant="outline" size="sm" onClick={refresh} disabled={isFetching} aria-label="Refresh comments">
                <RefreshCw className={`h-4 w-4 sm:mr-1 ${isFetching ? "animate-spin" : ""}`} /><span className="hidden sm:inline">Refresh</span>
              </Button>
            </div>

            <TabsContent value="review" className="mt-2 min-h-0 flex-1 data-[state=active]:flex data-[state=active]:flex-col">
              {dirty && <p className="border-y bg-muted px-4 py-2 text-xs">Showing the saved version. Your edits are not saved yet.</p>}
              <ShopDocumentViewer
                className="flex-1 border-t" content={doc.content} comments={data.comments}
                me={{ isOwner: true, reviewerId: null }} actions={actions} onChanged={refresh}
              />
            </TabsContent>

            <TabsContent value="edit" className="mt-2 min-h-0 flex-1 overflow-y-auto border-t p-4">
              <div className="space-y-3">
                <div>
                  <Label htmlFor="shop-doc-title">Title</Label>
                  <Input id="shop-doc-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><FileUp className="mr-1 h-4 w-4" />Import .md</Button>
                  <input ref={fileRef} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
                  <Button variant="outline" size="sm" onClick={() => downloadText(`${fileSafeName(title)}.md`, content, "text/markdown")}><Download className="mr-1 h-4 w-4" />Export .md</Button>
                  <span className="ml-auto flex gap-2">
                    <Button variant="ghost" size="sm" disabled={!dirty || saving} onClick={() => { setTitle(doc.title); setContent(doc.content); }}>Discard changes</Button>
                    <Button size="sm" disabled={!dirty || saving} onClick={() => save()}>{saving ? "Saving…" : "Save"}</Button>
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Switch between visual editing and Markdown at any time. Headings become the sections people comment on; keep a heading's wording to keep its comments in place.
                </p>
                <div role="group" aria-label="Editing mode" className="flex gap-2">
                  <Button type="button" size="sm" variant={editMode === "visual" ? "default" : "outline"} aria-pressed={editMode === "visual"} onClick={() => setEditMode("visual")}>Visual</Button>
                  <Button type="button" size="sm" variant={editMode === "markdown" ? "default" : "outline"} aria-pressed={editMode === "markdown"} onClick={() => setEditMode("markdown")}>Markdown</Button>
                </div>
                {editMode === "visual" ? <VisualMarkdownEditor content={content} onChange={setContent} /> : <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <Label htmlFor="shop-doc-content">Markdown</Label>
                    <Textarea id="shop-doc-content" value={content} maxLength={MAX_DOCUMENT_LENGTH} onChange={(e) => setContent(e.target.value)}
                      className="min-h-[50dvh] font-mono text-sm" spellCheck />
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-medium">Preview</p>
                    <div className="min-h-[50dvh] rounded-md border p-4">
                      <MarkdownDocument content={content} sections={previewSections} />
                    </div>
                  </div>
                </div>}
              </div>
            </TabsContent>

            <TabsContent value="share" className="mt-2 min-h-0 flex-1 overflow-y-auto border-t p-4">
              <div className="mx-auto max-w-2xl space-y-6">
                <section className="space-y-3 rounded-md border p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">Share link</h3>
                      <p className="text-sm text-muted-foreground">
                        Anyone with the link can read this document and comment under their own name. They see nothing else about your aircraft.
                      </p>
                    </div>
                    <Switch checked={doc.share_enabled} onCheckedChange={(v) => share({ share_enabled: v })} aria-label="Share with a link" />
                  </div>
                  <div className="flex gap-2">
                    <Input readOnly value={link} disabled={!doc.share_enabled} aria-label="Share link" onFocus={(e) => e.target.select()} />
                    <Button variant="outline" size="icon" aria-label="Copy link" disabled={!doc.share_enabled}
                      onClick={async () => ((await copyText(link)) ? toast.success("Link copied") : toast.error("Could not copy. Select the link and copy it."))}>
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" aria-label="Open link" disabled={!doc.share_enabled} asChild={doc.share_enabled}>
                      {doc.share_enabled ? <a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" /></a> : <ExternalLink className="h-4 w-4" />}
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => {
                      if (window.confirm("Replace the link? The current link stops working for everyone who has it, and people will be asked for their name again.")) share({ share_token: newShareToken() });
                    }}><RefreshCw className="mr-1 h-4 w-4" />Replace link</Button>
                    <span className="text-xs text-muted-foreground">Only needed if the link reached someone it should not have. Editing the document never changes the link.</span>
                  </div>
                </section>

                <section className="space-y-2 rounded-md border p-4">
                  <h3 className="font-semibold">People who opened the link</h3>
                  {data.reviewers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No one yet.</p>
                  ) : (
                    <ul className="divide-y text-sm">
                      {data.reviewers.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                          <span><span className="font-medium">{r.name}</span> <span className="text-muted-foreground">{r.email}</span></span>
                          <span className="text-xs text-muted-foreground">Last seen {format(new Date(r.last_seen_at), "MMM d, yyyy h:mm a")}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="space-y-2 rounded-md border p-4">
                  <h3 className="font-semibold">Download</h3>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => downloadText(`${fileSafeName(doc.title)}.md`, doc.content, "text/markdown")}>
                      <Download className="mr-1 h-4 w-4" />Document (.md)
                    </Button>
                    <Button variant="outline" size="sm" disabled={!threads.length}
                      onClick={() => downloadText(`${fileSafeName(doc.title)}-comments.md`, exportCommentsMarkdown(doc.title, threads, parseSections(doc.content)), "text/markdown")}>
                      <Download className="mr-1 h-4 w-4" />Comments (.md)
                    </Button>
                  </div>
                </section>

                <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={remove}>
                  <Trash2 className="mr-1 h-4 w-4" />Delete document
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        )}

        <AlertDialog open={!!orphans} onOpenChange={(open) => { if (!open) setOrphans(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Some comments will lose their section</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2">
                  <p>These headings are renamed or gone in the new text. Their comments are kept and marked Unassigned, and you can move them to a section afterwards.</p>
                  <ul className="list-disc pl-5">
                    {orphans?.map((o) => <li key={o.heading}>{o.heading} — {o.threads} {o.threads === 1 ? "comment" : "comments"}</li>)}
                  </ul>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction onClick={() => save(true)}>Save anyway</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

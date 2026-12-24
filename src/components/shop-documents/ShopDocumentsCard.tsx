import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, FileUp, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { documentTemplate, MAX_DOCUMENT_LENGTH } from "@/lib/shopDocument";
import { createShopDocument, hasNewComments, listShopDocuments } from "@/lib/shopDocumentApi";
import { ShopDocumentDialog } from "./ShopDocumentDialog";

interface Props {
  log: { id: string; user_id: string; aircraft_id: string };
}

/** Shop documents attached to one maintenance record. */
export function ShopDocumentsCard({ log }: Props) {
  const queryClient = useQueryClient();
  const listKey = ["shop-documents", log.id];
  const { data, error, isFetching } = useQuery({
    queryKey: listKey,
    queryFn: () => listShopDocuments(log.id),
    // Reopening a record must check the server, even if its cached list is fresh.
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const { data: ownerName } = useQuery({
    queryKey: ["profile-name", log.user_id],
    queryFn: async () => {
      const { data: profile } = await supabase.from("profiles").select("name").eq("id", log.user_id).maybeSingle();
      return profile?.name?.trim() || "Owner";
    },
  });

  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshList = () => queryClient.invalidateQueries({ queryKey: listKey });

  const create = async () => {
    const name = title.trim();
    if (!name) return;
    setBusy(true);
    try {
      const content = file ? await file.text() : documentTemplate(name);
      if (content.length > MAX_DOCUMENT_LENGTH) throw new Error("That file is too large for a shop document.");
      const doc = await createShopDocument({ userId: log.user_id, aircraftId: log.aircraft_id, maintenanceLogId: log.id, title: name, content });
      await refreshList();
      setCreating(false); setTitle(""); setFile(null);
      setOpenId(doc.id);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not create the document");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-lg"><FileText className="h-5 w-5" />Shop Documents</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setCreating(true)} aria-label="New shop document"><Plus className="h-4 w-4" /></Button>
      </CardHeader>
      <CardContent>
        {isFetching && <p role="status" className="text-sm text-muted-foreground">Refreshing shop documents…</p>}
        {error && <p className="text-sm text-destructive">Could not load shop documents.</p>}
        {!isFetching && !error && data && data.docs.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Notes, task lists and links for this job that you can share with the shop by link, and that they can comment on.
          </p>
        )}
        {data && data.docs.length > 0 && (
          <ul className="divide-y">
            {data.docs.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => setOpenId(d.id)} className="flex min-h-11 w-full flex-wrap items-center gap-2 py-2 text-left hover:bg-muted/50">
                  <span className="mr-auto font-medium">{d.title}</span>
                  {hasNewComments(d) && <Badge>New comments</Badge>}
                  {(data.openCounts[d.id] ?? 0) > 0 && <Badge variant="secondary">{data.openCounts[d.id]} open</Badge>}
                  <Badge variant="outline">{d.share_enabled ? "Shared" : "Private"}</Badge>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={creating} onOpenChange={(open) => { setCreating(open); if (!open) { setTitle(""); setFile(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New shop document</DialogTitle>
            <DialogDescription>It stays private until you turn on its share link.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create(); }}>
            <div>
              <Label htmlFor="new-shop-doc-title">Title</Label>
              <Input id="new-shop-doc-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Annual inspection work list" autoFocus />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}><FileUp className="mr-1 h-4 w-4" />Start from a .md file</Button>
              <input ref={fileRef} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <span className="text-sm text-muted-foreground">{file ? file.name : "Optional — otherwise it starts with Notes, Tasks and Links."}</span>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
              <Button type="submit" disabled={busy || !title.trim()}>{busy ? "Creating…" : "Create"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {openId && (
        <ShopDocumentDialog documentId={openId} ownerName={ownerName ?? "Owner"} onClose={() => setOpenId(null)} onListChanged={refreshList} />
      )}
    </Card>
  );
}

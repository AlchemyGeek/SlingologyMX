import { useMemo, useState } from "react";
import { FileText, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildThreads, parseSections, sectionKey, WHOLE_DOC, type DocComment } from "@/lib/shopDocument";
import type { CommentActions } from "@/lib/shopDocumentApi";
import { MarkdownDocument, sectionDomId } from "./MarkdownDocument";
import { CommentsPanel, type Me, type PanelFilter } from "./CommentsPanel";

interface Props {
  content: string;
  comments: DocComment[];
  me: Me;
  actions: CommentActions;
  onChanged: () => Promise<unknown> | void;
  className?: string;
}

/** The document beside its comments; on a phone the two are separate views. */
export function ShopDocumentViewer({ content, comments, me, actions, onChanged, className = "" }: Props) {
  const sections = useMemo(() => parseSections(content), [content]);
  const threads = useMemo(() => buildThreads(comments), [comments]);
  const [selected, setSelected] = useState<string>(WHOLE_DOC);
  const [filter, setFilter] = useState<PanelFilter>("section");
  const [phoneView, setPhoneView] = useState<"document" | "comments">("document");

  const openCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    threads.forEach((t) => { if (t.status === "open") counts[sectionKey(t.section_id)] = (counts[sectionKey(t.section_id)] ?? 0) + 1; });
    return counts;
  }, [threads]);
  const openTotal = threads.filter((t) => t.status === "open").length;

  const select = (key: string, scroll: boolean) => {
    setSelected(key);
    if (scroll && key !== WHOLE_DOC) {
      document.getElementById(sectionDomId(key))?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div className="flex gap-2 border-b p-2 lg:hidden">
        <Button size="sm" className="flex-1" variant={phoneView === "document" ? "default" : "outline"} onClick={() => setPhoneView("document")}>
          <FileText className="mr-1 h-4 w-4" />Document
        </Button>
        <Button size="sm" className="flex-1" variant={phoneView === "comments" ? "default" : "outline"} onClick={() => setPhoneView("comments")}>
          <MessageSquare className="mr-1 h-4 w-4" />Comments{openTotal ? ` (${openTotal})` : ""}
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className={`min-h-0 overflow-y-auto p-4 sm:p-6 ${phoneView === "document" ? "" : "hidden lg:block"}`}>
          <MarkdownDocument
            content={content} sections={sections} openCounts={openCounts}
            selectedSection={filter === "section" ? selected : null}
            onSelectSection={(id) => { select(id, false); setFilter("section"); setPhoneView("comments"); }}
          />
        </div>
        <aside className={`min-h-0 border-l bg-muted/30 ${phoneView === "comments" ? "" : "hidden lg:block"}`} aria-label="Comments">
          <CommentsPanel
            threads={threads} sections={sections} me={me} actions={actions}
            selected={selected} onSelect={(key) => select(key, true)}
            filter={filter} onFilterChange={setFilter} onChanged={onChanged}
          />
        </aside>
      </div>
    </div>
  );
}

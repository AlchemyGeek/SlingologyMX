import { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DocSection } from "@/lib/shopDocument";

interface Props {
  content: string;
  sections: DocSection[];
  /** Open threads per section id. Markers show only when onSelectSection is given. */
  openCounts?: Record<string, number>;
  selectedSection?: string | null;
  onSelectSection?: (sectionId: string) => void;
  className?: string;
}

export const sectionDomId = (id: string) => `shop-section-${id}`;

/** Renders Markdown safely (no raw HTML) with a comment marker beside each level 1–3 heading. */
export function MarkdownDocument({ content, sections, openCounts = {}, selectedSection, onSelectSection, className }: Props) {
  const byLine = useMemo(() => new Map(sections.map((s) => [s.line, s])), [sections]);

  const components = useMemo(() => {
    const heading = (Tag: "h1" | "h2" | "h3") =>
      function Heading({ node, children }: any) {
        const section = byLine.get(node?.position?.start?.line);
        if (!section) return <Tag>{children}</Tag>;
        const open = openCounts[section.id] ?? 0;
        return (
          <Tag id={sectionDomId(section.id)} className="scroll-mt-4">
            {children}
            {onSelectSection && (
              <button
                type="button"
                onClick={() => onSelectSection(section.id)}
                aria-label={`Comments on ${section.heading}${open ? ` (${open} open)` : ""}`}
                className={cn(
                  "ml-2 inline-flex min-h-7 items-center gap-1 rounded-full border px-2 align-middle text-xs font-medium transition-colors",
                  selectedSection === section.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : open
                      ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
                      : "border-border bg-background text-muted-foreground hover:bg-muted",
                )}
              >
                <MessageSquare className="h-3 w-3" />
                {open || "+"}
              </button>
            )}
          </Tag>
        );
      };
    return {
      h1: heading("h1"),
      h2: heading("h2"),
      h3: heading("h3"),
      a: ({ node: _node, ...props }: any) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byLine, openCounts, selectedSection, onSelectSection]);

  return (
    <div className={cn("shop-md", className)}>
      {content.trim() ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={components}
        >
          {content}
        </ReactMarkdown>
      ) : (
        <p className="text-muted-foreground">This document is empty.</p>
      )}
    </div>
  );
}

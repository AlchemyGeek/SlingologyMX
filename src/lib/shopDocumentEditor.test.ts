import { describe, expect, it } from "vitest";
import { MarkdownManager } from "@tiptap/markdown";
import { visualMarkdownExtensions } from "./shopDocumentEditor";
import { parseSections } from "./shopDocument";

const manager = () => new MarkdownManager({ extensions: visualMarkdownExtensions() });
const source = "# Shop Work\n\n## Brakes\n\nCheck **pads** and *rotors*.\n\n- [ ] Replace pads\n- [x] Inspect lines\n\n## References\n\n[Manual](https://example.com)\n\n| Part | Qty |\n| --- | --- |\n| Pad | 2 |\n\n```text\nXX/80\n```\n";

describe("visual Markdown editing", () => {
  it("keeps comment heading anchors when converted back to Markdown", () => {
    const md = manager();
    expect(parseSections(md.serialize(md.parse(source))).map(s => s.id)).toEqual(parseSections(source).map(s => s.id));
  });
  it("preserves formatting, checked tasks, links, tables and code across mode changes", () => {
    const md = manager();
    const doc = md.parse(source);
    const restored = md.parse(md.serialize(doc));
    expect(restored).toEqual(doc);
    const output = md.serialize(restored);
    for (const text of ["**pads**", "*rotors*", "[ ] Replace pads", "[x] Inspect lines", "https://example.com", "| Pad", "XX/80"]) expect(output).toContain(text);
  });
  it("converts a visual text change back into the same Markdown document", () => {
    const md = manager();
    const doc = md.parse("## Brakes\n\nInspect pads");
    doc.content![1].content![0].text = "Replace pads";
    expect(md.serialize(doc)).toContain("Replace pads");
    expect(parseSections(md.serialize(doc))[0].id).toBe("brakes");
  });
});
import { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { visualMarkdownExtensions } from "@/lib/shopDocumentEditor";
import { Bold, Italic, Strikethrough, List, ListOrdered, ListTodo, Link, Unlink, Quote, Code, Undo2, Redo2, Table } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Markdown remains the source of truth; mounting or switching modes never rewrites it. */
export function VisualMarkdownEditor({ content, onChange }: { content: string; onChange: (value: string) => void }) {
  const lastEmitted = useRef(content);
  const pendingEmissions = useRef(new Set<string>());
  const editor = useEditor({
    extensions: visualMarkdownExtensions(),
    content,
    contentType: "markdown",
    editorProps: {
      attributes: { class: "shop-md min-h-[50dvh] p-4 outline-none", role: "textbox", "aria-label": "Visual document editor", "aria-multiline": "true" },
    },
    onUpdate: ({ editor }) => {
      const markdown = editor.getMarkdown();
      lastEmitted.current = markdown;
      pendingEmissions.current.add(markdown);
      onChange(markdown);
    },
  });

  useEffect(() => {
    if (!editor) return;
    // React can commit an earlier keystroke after the editor has already emitted the next.
    // Those echoes must never reset the document or its selection while typing.
    if (pendingEmissions.current.has(content)) {
      pendingEmissions.current.delete(content);
      return;
    }
    if (content === lastEmitted.current) return;
    pendingEmissions.current.clear();
    lastEmitted.current = content;
    editor.commands.setContent(content, { contentType: "markdown", emitUpdate: false });
  }, [content, editor]);

  if (!editor) return null;
  const control = (label: string, icon: React.ReactNode, action: () => void, active = false, disabled = false) => (
    <Button key={label} type="button" variant={active ? "secondary" : "ghost"} size="icon" className="h-10 w-10"
      aria-label={label} title={label} aria-pressed={active} disabled={disabled} onClick={action}>{icon}</Button>
  );
  const setLink = () => {
    const url = window.prompt("Link address (https://… or mailto:…)", editor.getAttributes("link").href ?? "https://");
    if (url === null) return;
    if (!url.trim()) { editor.chain().focus().extendMarkRange("link").unsetLink().run(); return; }
    if (!/^(https?:\/\/|mailto:|tel:)/i.test(url.trim())) return;
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };
  return (
    <div className="rounded-md border">
      <div role="toolbar" aria-label="Document formatting" className="flex flex-wrap items-center gap-1 border-b bg-muted/40 p-2">
        {control("Paragraph", <span className="text-sm">¶</span>, () => editor.chain().focus().setParagraph().run(), editor.isActive("paragraph"))}
        {([1, 2, 3] as const).map((level) => control(`Heading ${level}`, <span className="text-sm font-semibold">H{level}</span>, () => editor.chain().focus().toggleHeading({ level }).run(), editor.isActive("heading", { level })))}
        {control("Bold", <Bold className="h-4 w-4" />, () => editor.chain().focus().toggleBold().run(), editor.isActive("bold"))}
        {control("Italic", <Italic className="h-4 w-4" />, () => editor.chain().focus().toggleItalic().run(), editor.isActive("italic"))}
        {control("Strikethrough", <Strikethrough className="h-4 w-4" />, () => editor.chain().focus().toggleStrike().run(), editor.isActive("strike"))}
        {control("Bullet list", <List className="h-4 w-4" />, () => editor.chain().focus().toggleBulletList().run(), editor.isActive("bulletList"))}
        {control("Numbered list", <ListOrdered className="h-4 w-4" />, () => editor.chain().focus().toggleOrderedList().run(), editor.isActive("orderedList"))}
        {control("Task list", <ListTodo className="h-4 w-4" />, () => editor.chain().focus().toggleTaskList().run(), editor.isActive("taskList"))}
        {control("Add or edit link", <Link className="h-4 w-4" />, setLink, editor.isActive("link"))}
        {control("Remove link", <Unlink className="h-4 w-4" />, () => editor.chain().focus().unsetLink().run(), false, !editor.isActive("link"))}
        {control("Quote", <Quote className="h-4 w-4" />, () => editor.chain().focus().toggleBlockquote().run(), editor.isActive("blockquote"))}
        {control("Code block", <Code className="h-4 w-4" />, () => editor.chain().focus().toggleCodeBlock().run(), editor.isActive("codeBlock"))}
        {control("Insert table", <Table className="h-4 w-4" />, () => editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run())}
        {editor.isActive("table") && <Button type="button" variant="ghost" size="sm" onClick={() => editor.chain().focus().deleteTable().run()}>Delete table</Button>}
        {control("Undo", <Undo2 className="h-4 w-4" />, () => editor.chain().focus().undo().run(), false, !editor.can().undo())}
        {control("Redo", <Redo2 className="h-4 w-4" />, () => editor.chain().focus().redo().run(), false, !editor.can().redo())}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
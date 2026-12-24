# Oil Analysis
- [x] Prevent repeated compliance History entries on unchanged saves; seven regression tests passed and an unchanged save of the affected bulletin's maintenance record kept the History count at three; existing audit records preserved.
- [x] Improve engine serial extraction and aircraft equipment correlation; equipment selector verified signed-in without changing existing samples. Actual report extraction awaits a supplied PDF.
- [x] Aircraft-scoped records, optional maintenance link, manual entry and review.
- [x] Transient, lab-agnostic PDF extraction with safe error handling.
- [x] Trends, normalized statistics, and reference-based health checks.
- [x] Backup schema 2.1 and backward-compatible export/import.
- [x] Tests and signed-in desktop/mobile verification; synthetic lab PDF extraction and backup round-trip passed.
- [ ] Validate actual laboratory layouts — waiting for user-supplied Blackstone and other lab PDFs.

# Client-independent connector
- [x] Update descriptions and unified date conventions.
- [x] Verify tests, generated manifest and real-record examples.
- [ ] Republish updated connector — waits for owner publication.

# Shop documents
- [x] Show unread shop documents in the existing reminder bell; tests and signed-in browser checks verified badge, document opening, seen-state clearing, and phone layout using simulated comment responses without changing live records.
- [x] Visual/Markdown editing modes; 10 tests passed, signed-in desktop/phone checks verified exact source preservation on switching, visual bold editing, saved review, and task layout.
- [x] Markdown documents on maintenance records with share link, shop comments, unassigned/move, undo and backup 2.3; full flow checked in a browser.
- [ ] Publish so shops can open share links on the live site — waits for owner publication.
- [ ] Versions of a document — deferred by the owner ("consider later").

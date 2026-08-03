# Workbench desktop

An original, local-first desktop workspace inspired by the interaction architecture of the Codex macOS app. Workbench currently has three roles:

- **Agent** — the conversational planning and automation shell.
- **Studio** — a minimal LaTeX project editor with a local compiler and PDF preview.
- **Papers** — a local Part IA archive for finding, arranging, transcribing, and exporting Cambridge Engineering papers.

## Run

```bash
npm install
npm start
```

The Vite renderer supports React Fast Refresh. A first-run Studio project is created at `~/Documents/Workbench/Projects/Welcome` and compiled with the locally installed TeX Live tools.

## LaTeX Studio

- Structured project tree for `.tex`, `.bib`, `.sty`, and `.cls` files.
- Right-click project-tree actions for named files and folders, rename, confirmed deletion, and multi-file upload, including common image and PDF assets.
- Persistent Projects library with recent-project search, last-opened state, and one-click switching.
- New-project templates and native folder opening for existing local LaTeX projects.
- Monaco source editor with autosave, LaTeX highlighting, command/environment suggestions, snippets, and matching `\end{...}` completion.
- Selection-aware LaTeX formatting for bold, italic, inline math, and display math from the keyboard or source toolbar.
- A clearly labelled editable Title field that updates the project’s `\title{...}` value.
- A focused visual editor for headings, prose, and rendered equations.
- Local `latexmk` builds with `-synctex=1` and a Retina-resolution PDF.js viewer.
- Instant PDF download using the editable document title, plus a guided title-and-topic export into Papers › Worksheets.
- Pointer-centred trackpad pinch zoom from 35% to 400%; ordinary two-finger scrolling remains unchanged.
- Compiler diagnostics and full build logs.
- Double-click source to locate its PDF position; double-click the PDF to return to source.
- Open any local LaTeX project from the Studio sidebar.

Shortcuts:

- `Command-S` — save the active source file.
- `Command-Enter` — compile the project.
- `Command-E` — switch between Source and Visual modes.
- `Control-B` / `Command-B` — bold the selection while the source editor is focused.
- `Control-I` / `Command-I` — italicize the selection while the source editor is focused.
- `Shift-$` — wrap the current selection in inline math.
- `Command-B` — collapse or reveal the sidebar outside the source editor.
- `Command-N` — create a thread in Agent mode.

The visual editor is intentionally conservative: unsupported LaTeX structures stay in source form so edits do not silently damage the document.

## Part IA Papers

The Papers workspace reads its local archive from `~/Documents/Workbench/Papers/Part IA`. It offers Preview and List modes, filters for paper, year, type, and topic, ordered multi-selection, local PDF opening, and export into the active Studio project.

Compiled Studio PDFs exported to Papers are kept in `~/Documents/Workbench/Papers/Worksheets`. The Worksheets section uses the paper-preview renderer and supports search, topic filtering, editable topic labels, local PDF opening, and deletion.

The checked-in sync utility reconstructs the live CamCrribs Part IA question-paper catalog and deliberately excludes crib/solution URLs:

```bash
node scripts/sync-camcribs-ia.mjs
```

Transcription creates structured text and LaTeX, rendered page references, detected embedded images, topic tags, and question records in the archive's local SQLite database. This first pass is deterministic and local; complex equations and diagrams remain linked to page/image assets for later AI-assisted refinement.

## Boundaries

- The app recreates layout and interaction patterns with original source code.
- It does not contain extracted OpenAI assets, application code, services, or trademarks.
- Privileged desktop operations belong in the Electron main process and are exposed through narrow preload APIs.

## Architecture

The renderer never receives Node access. File operations, local TeX processes, PDF ingestion, SQLite indexing, and SyncTeX run in Electron's main process behind a typed, narrow preload bridge. All project and archive paths are resolved against their active roots to reject traversal outside those directories.

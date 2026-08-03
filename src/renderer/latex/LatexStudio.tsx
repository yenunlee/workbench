import Editor, { loader, type BeforeMount, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import {
  Check,
  ChevronDown,
  CircleAlert,
  Code2,
  Columns2,
  Eye,
  FileCode2,
  PanelBottom,
  Pencil,
  Play,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ForwardSyncResult, InverseSyncResult } from '../../shared/latex-types';
import { PdfPreview } from './PdfPreview';
import { useLatexWorkspace } from './LatexWorkspaceContext';
import { VisualLatexEditor } from './VisualLatexEditor';
import { registerLatexCompletionProvider, setLatexCompletionProjectFiles } from './latexCompletion';

self.MonacoEnvironment = {
  getWorker() {
    return new EditorWorker();
  },
};
loader.config({ monaco });

let latexLanguageConfigured = false;

const configureLatex: BeforeMount = (monacoApi) => {
  if (latexLanguageConfigured) return;
  latexLanguageConfigured = true;
  if (!monacoApi.languages.getLanguages().some((language: { id: string }) => language.id === 'latex')) {
    monacoApi.languages.register({ id: 'latex', extensions: ['.tex', '.sty', '.cls'] });
  }
  monacoApi.languages.setMonarchTokensProvider('latex', {
    tokenizer: {
      root: [
        [/%.*$/, 'comment'],
        [/\\(?:documentclass|usepackage|begin|end|section|subsection|title|author|input|include)\b/, 'keyword'],
        [/\\[a-zA-Z@]+/, 'tag'],
        [/\$\$?/, { token: 'string', next: '@math' }],
        [/[{}\[\]]/, 'delimiter'],
      ],
      math: [
        [/\\[a-zA-Z]+/, 'type'],
        [/\$\$?/, { token: 'string', next: '@pop' }],
        [/[{}^_]/, 'delimiter'],
      ],
    },
  });
  monacoApi.languages.setLanguageConfiguration('latex', {
    comments: { lineComment: '%' },
    brackets: [['{', '}'], ['[', ']'], ['(', ')']],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '$', close: '$' },
      { open: '``', close: "''" },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '$', close: '$' },
    ],
  });

  registerLatexCompletionProvider(monacoApi);
};

export function LatexStudio({ theme, sidebarToggle }: { theme: 'system' | 'light' | 'dark'; sidebarToggle?: React.ReactNode }) {
  const {
    activeFile,
    compile,
    compileResult,
    compileState,
    documentTitle,
    error,
    forwardSync,
    inverseSync,
    openFile,
    pdfData,
    project,
    save,
    saveState,
    setSource,
    setDocumentTitle,
    source,
  } = useLatexWorkspace();
  const [editorMode, setEditorMode] = useState<'source' | 'visual'>('source');
  const [titleDraft, setTitleDraft] = useState(documentTitle);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [compileFeedback, setCompileFeedback] = useState<'idle' | 'success' | 'error'>('idle');
  const [split, setSplit] = useState(50);
  const [syncTarget, setSyncTarget] = useState<ForwardSyncResult | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const splitDrag = useRef<{ x: number; split: number; width: number } | null>(null);
  const syncFeedbackTimer = useRef<number | null>(null);
  const compileFeedbackTimer = useRef<number | null>(null);
  const compileInFlight = useRef(false);

  useEffect(() => setTitleDraft(documentTitle), [documentTitle]);

  useEffect(() => {
    setLatexCompletionProjectFiles(project?.files ?? []);
  }, [project?.files, project?.root]);

  const showSyncFeedback = useCallback((message: string) => {
    if (syncFeedbackTimer.current) window.clearTimeout(syncFeedbackTimer.current);
    setSyncFeedback(message);
    syncFeedbackTimer.current = window.setTimeout(() => setSyncFeedback(null), 1800);
  }, []);

  const triggerCompile = useCallback(async () => {
    if (compileInFlight.current) return;
    compileInFlight.current = true;
    if (compileFeedbackTimer.current) window.clearTimeout(compileFeedbackTimer.current);
    setCompileFeedback('idle');
    try {
      const result = await compile();
      if (!result) return;
      const feedback = result.success ? 'success' : 'error';
      setCompileFeedback(feedback);
      if (!result.success) setConsoleOpen(true);
      compileFeedbackTimer.current = window.setTimeout(() => setCompileFeedback('idle'), result.success ? 1100 : 700);
    } finally {
      compileInFlight.current = false;
    }
  }, [compile]);

  const wrapSelection = useCallback((prefix: string, suffix: string) => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    const selection = editor?.getSelection();
    if (!editor || !model || !selection) return;
    const selectedText = model.getValueInRange(selection);
    const selectionStartOffset = model.getOffsetAt(selection.getStartPosition());
    editor.pushUndoStop();
    editor.executeEdits('latex-format', [{ range: selection, text: `${prefix}${selectedText}${suffix}`, forceMoveMarkers: true }]);
    if (selectedText) {
      const start = model.getPositionAt(selectionStartOffset + prefix.length);
      const end = model.getPositionAt(selectionStartOffset + prefix.length + selectedText.length);
      editor.setSelection(new monaco.Selection(start.lineNumber, start.column, end.lineNumber, end.column));
    } else {
      editor.setPosition(model.getPositionAt(selectionStartOffset + prefix.length));
    }
    editor.pushUndoStop();
    editor.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        void triggerCompile();
        return;
      }
      if (event.metaKey && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        setEditorMode((mode) => (mode === 'source' ? 'visual' : 'source'));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [save, triggerCompile]);

  useEffect(() => {
    const onMouseMove = (event: MouseEvent) => {
      if (!splitDrag.current) return;
      const delta = ((event.clientX - splitDrag.current.x) / splitDrag.current.width) * 100;
      setSplit(Math.min(72, Math.max(28, splitDrag.current.split + delta)));
    };
    const onMouseUp = () => {
      splitDrag.current = null;
      document.body.classList.remove('is-resizing');
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  useEffect(
    () => () => {
      if (syncFeedbackTimer.current) window.clearTimeout(syncFeedbackTimer.current);
      if (compileFeedbackTimer.current) window.clearTimeout(compileFeedbackTimer.current);
    },
    [],
  );

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;
    editor.addAction({
      id: 'latex.trigger-suggestions',
      label: 'Show LaTeX suggestions',
      keybindings: [monaco.KeyMod.WinCtrl | monaco.KeyCode.Space],
      run: () => editor.trigger('latex-autocomplete', 'editor.action.triggerSuggest', {}),
    });
    const addFormattingAction = (
      id: string,
      label: string,
      prefix: string,
      suffix: string,
      keyCode: monaco.KeyCode,
    ) => editor.addAction({
      id,
      label,
      keybindings: [
        monaco.KeyMod.CtrlCmd | keyCode,
        monaco.KeyMod.WinCtrl | keyCode,
      ],
      run: () => wrapSelection(prefix, suffix),
    });
    addFormattingAction('latex.bold', 'Bold selection', '\\textbf{', '}', monaco.KeyCode.KeyB);
    addFormattingAction('latex.italic', 'Italicize selection', '\\textit{', '}', monaco.KeyCode.KeyI);
    editor.addAction({
      id: 'latex.inline-math',
      label: 'Wrap selection in inline math',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Digit4],
      run: () => wrapSelection('$', '$'),
    });
    editor.addAction({
      id: 'latex.display-math',
      label: 'Wrap selection in display math',
      keybindings: [
        monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyM,
        monaco.KeyMod.WinCtrl | monaco.KeyMod.Shift | monaco.KeyCode.KeyM,
      ],
      run: () => wrapSelection('$$\n', '\n$$'),
    });
    editor.onKeyDown((event) => {
      const selection = editor.getSelection();
      if (event.browserEvent.key !== '$' || !event.browserEvent.shiftKey || !selection || selection.isEmpty()) return;
      event.preventDefault();
      event.stopPropagation();
      wrapSelection('$', '$');
    });
    editor.onMouseDown((event) => {
      if (event.event.detail !== 2 || !event.target.position) return;
      const { lineNumber, column } = event.target.position;
      void forwardSync(lineNumber, column)
        .then((result) => {
          if (!result) {
            showSyncFeedback('No PDF match');
            return;
          }
          setSyncTarget(result);
          showSyncFeedback(`Located on page ${result.page}`);
        })
        .catch(() => showSyncFeedback('SyncTeX unavailable'));
    });
  };

  const goToSource = useCallback(
    async (result: InverseSyncResult | null) => {
      if (!result) return;
      if (result.file !== activeFile) await openFile(result.file);
      setEditorMode('source');
      window.setTimeout(() => {
        editorRef.current?.setPosition({ lineNumber: result.line, column: result.column });
        editorRef.current?.revealLineInCenter(result.line);
        editorRef.current?.focus();
      }, 80);
    },
    [activeFile, openFile],
  );

  const requestSourceLine = (line: number) => {
    setEditorMode('source');
    window.setTimeout(() => {
      editorRef.current?.setPosition({ lineNumber: line, column: 1 });
      editorRef.current?.revealLineInCenter(line);
      editorRef.current?.focus();
    }, 50);
  };

  const resolvedTheme = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    ? 'vs-dark'
    : 'vs';

  return (
    <div className={`latex-studio ${consoleOpen ? 'latex-studio--console' : ''}`}>
      <div className="studio-topbar">
        {sidebarToggle}
        <div className="studio-breadcrumb">
          <span className="studio-document-title-label"><Pencil size={11} />Title</span>
          <input
            className="studio-document-title"
            value={titleDraft}
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={() => {
              if (titleDraft.trim() && titleDraft.trim() !== documentTitle) {
                void setDocumentTitle(titleDraft).catch(() => setTitleDraft(documentTitle));
              } else {
                setTitleDraft(documentTitle);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') { setTitleDraft(documentTitle); event.currentTarget.blur(); }
            }}
            aria-label="Document title"
            title="Edit document title"
            maxLength={100}
          />
          <span>/</span>
          <strong>{activeFile || 'main.tex'}</strong>
          <span className={`save-indicator save-indicator--${saveState}`}>
            {saveState === 'saved' ? <Check size={12} /> : null}
            {saveState}
          </span>
        </div>
        <div className="editor-mode-switch" role="tablist" aria-label="Editor mode">
          <button className={editorMode === 'source' ? 'active' : ''} type="button" onClick={() => setEditorMode('source')}>
            <Code2 size={13} /> Source
          </button>
          <button className={editorMode === 'visual' ? 'active' : ''} type="button" onClick={() => setEditorMode('visual')}>
            <Eye size={13} /> Visual
          </button>
        </div>
        <div className="studio-actions">
          <button className="studio-quiet-button" type="button" onClick={() => setConsoleOpen((open) => !open)}>
            <PanelBottom size={14} />
            <span>Logs</span>
          </button>
          <button
            className={`compile-button ${compileState === 'compiling' ? 'compile-button--busy' : ''} ${compileFeedback !== 'idle' ? `compile-button--${compileFeedback}` : ''}`}
            type="button"
            onClick={() => void triggerCompile()}
            disabled={compileState === 'compiling'}
            aria-live="polite"
          >
            {compileFeedback === 'success'
              ? <Check className="compile-button__status-icon" size={13} strokeWidth={2.5} />
              : compileFeedback === 'error'
                ? <CircleAlert className="compile-button__status-icon" size={13} />
                : <Play size={13} fill="currentColor" />}
            <span>{compileState === 'compiling' ? 'Compiling' : compileFeedback === 'success' ? 'Compiled' : 'Compile'}</span>
            <ChevronDown size={12} />
          </button>
        </div>
      </div>

      <div className="studio-split" style={{ '--editor-split': `${split}%` } as React.CSSProperties}>
        <section className="source-editor-panel">
          <div className="panel-toolbar source-toolbar">
            <div className="panel-title"><FileCode2 size={14} /><span>{activeFile || 'main.tex'}</span></div>
            <span className={`sync-hint ${syncFeedback ? 'sync-hint--active' : ''}`}>
              {syncFeedback ?? 'Double-click source ↔ PDF'}
            </span>
          </div>
          <div className="source-editor-content">
            {editorMode === 'source' ? (
              <Editor
                beforeMount={configureLatex}
                onMount={handleMount}
                language="latex"
                path={activeFile || 'main.tex'}
                value={source}
                onChange={(value) => setSource(value ?? '')}
                theme={resolvedTheme}
                options={{
                  automaticLayout: true,
                  minimap: { enabled: false },
                  fontFamily: 'SFMono-Regular, SF Mono, Menlo, monospace',
                  fontSize: 13,
                  lineHeight: 21,
                  padding: { top: 14, bottom: 20 },
                  scrollBeyondLastLine: false,
                  smoothScrolling: true,
                  wordWrap: 'on',
                  renderLineHighlight: 'line',
                  overviewRulerBorder: false,
                  overviewRulerLanes: 0,
                  folding: true,
                  glyphMargin: false,
                  lineNumbersMinChars: 3,
                  tabSize: 2,
                  quickSuggestions: { other: true, comments: false, strings: true },
                  suggestOnTriggerCharacters: true,
                  snippetSuggestions: 'top',
                  tabCompletion: 'on',
                  acceptSuggestionOnEnter: 'smart',
                  wordBasedSuggestions: 'off',
                }}
              />
            ) : (
              <VisualLatexEditor source={source} onChange={setSource} onRequestSource={requestSourceLine} />
            )}
          </div>
        </section>

        <div
          className="studio-divider"
          onMouseDown={(event) => {
            splitDrag.current = { x: event.clientX, split, width: event.currentTarget.parentElement?.clientWidth ?? 1 };
            document.body.classList.add('is-resizing');
          }}
        >
          <Columns2 size={12} />
        </div>

        <PdfPreview
          data={pdfData}
          compiling={compileState === 'compiling'}
          title={documentTitle}
          sourceProject={project?.name ?? 'Worksheet'}
          sourceRoot={project?.root}
          sourceEntryFile={project?.entryFile}
          syncTarget={syncTarget}
          onInverseSync={async (page, x, y) => {
            const result = await inverseSync(page, x, y);
            await goToSource(result);
            return result;
          }}
        />
      </div>

      {consoleOpen && (
        <section className="compile-console">
          <div className="compile-console-header">
            <div>
              {compileResult?.success ? <Check size={14} /> : <CircleAlert size={14} />}
              <strong>{compileResult?.success ? 'Compiled successfully' : 'Compile output'}</strong>
              {compileResult && <span>{(compileResult.durationMs / 1000).toFixed(1)}s</span>}
            </div>
            <button type="button" onClick={() => setConsoleOpen(false)} aria-label="Close logs"><X size={14} /></button>
          </div>
          {error && <div className="compile-error-banner">{error}</div>}
          {compileResult?.diagnostics.length ? (
            <div className="diagnostic-list">
              {compileResult.diagnostics.map((diagnostic, index) => (
                <div className={`diagnostic diagnostic--${diagnostic.severity}`} key={`${diagnostic.message}-${index}`}>
                  <span>{diagnostic.file}{diagnostic.line ? `:${diagnostic.line}` : ''}</span>
                  <p>{diagnostic.message}</p>
                </div>
              ))}
            </div>
          ) : (
            <pre>{compileResult?.log.slice(-5000) || 'No compiler messages.'}</pre>
          )}
        </section>
      )}
    </div>
  );
}

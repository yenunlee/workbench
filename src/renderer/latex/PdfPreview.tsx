import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileOutput,
  FolderInput,
  LoaderCircle,
  Maximize2,
  Minus,
  Plus,
  Tags,
  X,
} from 'lucide-react';
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { type MouseEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { ForwardSyncResult, InverseSyncResult } from '../../shared/latex-types';
import type { PartIAPaperCode } from '../../shared/part-ia-syllabus';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MIN_ZOOM = 35;
const MAX_ZOOM = 400;

const clampZoom = (value: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));

const worksheetTopicGroupDetails: Record<PartIAPaperCode, string> = {
  '1P1': 'Mechanics and thermofluids',
  '1P2': 'Structures and materials',
  '1P3': 'Circuits and electromagnetics',
  '1P4': 'Mathematics and computing',
};

const worksheetPaperGroups = (['1P1', '1P2', '1P3', '1P4'] as PartIAPaperCode[]).map((paper) => ({
  paper,
  description: worksheetTopicGroupDetails[paper],
}));

type PdfPageSize = { width: number; height: number; scale: number };

function ContinuousPdfPage({
  document,
  pageNumber,
  zoom,
  syncTarget,
  setPageRef,
  onPageSize,
  onInverseSync,
}: {
  document: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  syncTarget: ForwardSyncResult | null;
  setPageRef: (pageNumber: number, element: HTMLDivElement | null) => void;
  onPageSize: (pageNumber: number, size: PdfPageSize) => void;
  onInverseSync: (page: number, x: number, y: number) => Promise<InverseSyncResult | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<PdfPageSize>({ width: 0, height: 0, scale: zoom / 100 });

  useEffect(() => {
    let cancelled = false;
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | null = null;
    void document.getPage(pageNumber).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const scale = zoom / 100;
      const outputScale = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
      const displayViewport = page.getViewport({ scale });
      const renderViewport = page.getViewport({ scale: scale * outputScale });
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) return;
      const nextSize = { width: displayViewport.width, height: displayViewport.height, scale };
      canvas.width = Math.ceil(renderViewport.width);
      canvas.height = Math.ceil(renderViewport.height);
      canvas.style.width = `${displayViewport.width}px`;
      canvas.style.height = `${displayViewport.height}px`;
      setSize(nextSize);
      onPageSize(pageNumber, nextSize);
      renderTask = page.render({ canvas, canvasContext: context, viewport: renderViewport });
      return renderTask.promise;
    }).catch((error: unknown) => {
      if (!cancelled && (error as { name?: string }).name !== 'RenderingCancelledException') {
        console.error(`Unable to render PDF page ${pageNumber}.`, error);
      }
    });
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [document, onPageSize, pageNumber, zoom]);

  const handleDoubleClick = async (event: MouseEvent<HTMLCanvasElement>) => {
    const rectangle = event.currentTarget.getBoundingClientRect();
    await onInverseSync(
      pageNumber,
      (event.clientX - rectangle.left) / size.scale,
      (event.clientY - rectangle.top) / size.scale,
    );
  };

  return (
    <div
      className="pdf-page-wrap"
      data-pdf-page={pageNumber}
      ref={(element) => setPageRef(pageNumber, element)}
      style={size.width ? { width: size.width, height: size.height } : undefined}
    >
      <canvas ref={canvasRef} onDoubleClick={(event) => void handleDoubleClick(event)} />
      <span className="pdf-page-number">{pageNumber}</span>
      {syncTarget?.page === pageNumber && (
        <span className="sync-highlight" style={{ left: syncTarget.x * size.scale, top: syncTarget.y * size.scale }} />
      )}
    </div>
  );
}

export function PdfPreview({
  data,
  compiling,
  syncTarget,
  onInverseSync,
  title,
  sourceProject,
  sourceRoot,
  sourceEntryFile,
  readOnly = false,
}: {
  data: Uint8Array | null;
  compiling: boolean;
  syncTarget: ForwardSyncResult | null;
  onInverseSync: (page: number, x: number, y: number) => Promise<InverseSyncResult | null>;
  title: string;
  sourceProject: string;
  sourceRoot?: string;
  sourceEntryFile?: string;
  readOnly?: boolean;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const exportTopicPickerRef = useRef<HTMLDivElement>(null);
  const zoomAnchorRef = useRef<{
    pageNumber: number;
    pageX: number;
    pageY: number;
    pointerX: number;
    pointerY: number;
  } | null>(null);
  const lastSyncTargetRef = useRef('');
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(105);
  const [pageSizes, setPageSizes] = useState<Record<number, PdfPageSize>>({});
  const [action, setAction] = useState<'idle' | 'downloading' | 'downloaded' | 'exporting' | 'exported'>('idle');
  const [actionError, setActionError] = useState<string | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportTitle, setExportTitle] = useState(title);
  const [exportTopic, setExportTopic] = useState('');
  const [exportTopicMenuOpen, setExportTopicMenuOpen] = useState(false);
  const actionTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (actionTimerRef.current) window.clearTimeout(actionTimerRef.current);
  }, []);

  useEffect(() => {
    if (!exportTopicMenuOpen) return;
    const closeOnOutsideClick = (event: globalThis.MouseEvent) => {
      if (!exportTopicPickerRef.current?.contains(event.target as Node)) setExportTopicMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExportTopicMenuOpen(false);
    };
    window.addEventListener('mousedown', closeOnOutsideClick);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('mousedown', closeOnOutsideClick);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [exportTopicMenuOpen]);

  const selectedPaperGroup = worksheetPaperGroups.find((group) => group.paper === exportTopic);

  const finishAction = (nextAction: 'downloaded' | 'exported') => {
    setAction(nextAction);
    if (actionTimerRef.current) window.clearTimeout(actionTimerRef.current);
    actionTimerRef.current = window.setTimeout(() => setAction('idle'), 1800);
  };

  const downloadPdf = async () => {
    if (!data || action === 'downloading' || action === 'exporting') return;
    setAction('downloading');
    setActionError(null);
    try {
      await window.workbench.latex.downloadPdf(data, `${title}.pdf`);
      finishAction('downloaded');
    } catch (error) {
      setAction('idle');
      setActionError(error instanceof Error ? error.message : String(error));
    }
  };

  const exportToPapers = async () => {
    if (!data || !exportTitle.trim() || !exportTopic || action === 'downloading' || action === 'exporting') return;
    setAction('exporting');
    setActionError(null);
    try {
      await window.workbench.papers.exportWorksheet(
        data,
        exportTitle.trim(),
        exportTopic,
        sourceProject,
        sourceRoot,
        sourceEntryFile,
      );
      setExportDialogOpen(false);
      finishAction('exported');
    } catch (error) {
      setAction('idle');
      setActionError(error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    if (!data) {
      setDocument(null);
      return;
    }
    let cancelled = false;
    const task = getDocument({ data: data.slice() });
    void task.promise
      .then((nextDocument) => {
        if (cancelled) return;
        setDocument(nextDocument);
        setPageSizes({});
        pageRefs.current.clear();
        setPageNumber((current) => Math.min(current, nextDocument.numPages));
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error('Unable to load PDF preview.', error);
      });
    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [data]);

  const setPageRef = useCallback((number: number, element: HTMLDivElement | null) => {
    if (element) pageRefs.current.set(number, element);
    else pageRefs.current.delete(number);
  }, []);

  const updatePageSize = useCallback((number: number, size: PdfPageSize) => {
    setPageSizes((current) => {
      const existing = current[number];
      if (existing && existing.width === size.width && existing.height === size.height && existing.scale === size.scale) return current;
      return { ...current, [number]: size };
    });
  }, []);

  const scrollToPage = (number: number, behavior: ScrollBehavior = 'smooth') => {
    const scroller = scrollerRef.current;
    const page = pageRefs.current.get(number);
    if (!scroller || !page) return;
    scroller.scrollTo({ top: Math.max(0, page.offsetTop - 18), left: scroller.scrollLeft, behavior });
  };

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !document) return;
    let frame = 0;
    const updateVisiblePage = () => {
      const scrollerRectangle = scroller.getBoundingClientRect();
      let nearestPage = 1;
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (const [number, page] of pageRefs.current) {
        const rectangle = page.getBoundingClientRect();
        const distance = Math.abs(rectangle.top - scrollerRectangle.top - 18);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestPage = number;
        }
      }
      setPageNumber((current) => current === nearestPage ? current : nearestPage);
    };
    const onScroll = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updateVisiblePage);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    updateVisiblePage();
    return () => {
      window.cancelAnimationFrame(frame);
      scroller.removeEventListener('scroll', onScroll);
    };
  }, [document]);

  useEffect(() => {
    if (!syncTarget || !pageSizes[syncTarget.page]) return;
    const syncKey = `${syncTarget.page}:${syncTarget.x}:${syncTarget.y}`;
    if (lastSyncTargetRef.current === syncKey) return;
    lastSyncTargetRef.current = syncKey;
    const page = pageRefs.current.get(syncTarget.page);
    const scroller = scrollerRef.current;
    const size = pageSizes[syncTarget.page];
    if (!page || !scroller) return;
    setPageNumber(syncTarget.page);
    scroller.scrollTo({
      left: Math.max(0, page.offsetLeft + syncTarget.x * size.scale - scroller.clientWidth / 2),
      top: Math.max(0, page.offsetTop + syncTarget.y * size.scale - scroller.clientHeight / 2),
      behavior: 'smooth',
    });
  }, [pageSizes, syncTarget]);

  useEffect(() => {
    const anchor = zoomAnchorRef.current;
    const scroller = scrollerRef.current;
    const page = anchor ? pageRefs.current.get(anchor.pageNumber) : null;
    const size = anchor ? pageSizes[anchor.pageNumber] : null;
    if (!anchor || !scroller || !page || !size || Math.abs(size.scale - zoom / 100) > 0.001) return;

    const frame = window.requestAnimationFrame(() => {
      const scrollerRectangle = scroller.getBoundingClientRect();
      const pageRectangle = page.getBoundingClientRect();
      const pageLeft = scroller.scrollLeft + pageRectangle.left - scrollerRectangle.left;
      const pageTop = scroller.scrollTop + pageRectangle.top - scrollerRectangle.top;
      scroller.scrollTo({
        left: pageLeft + anchor.pageX * size.scale - anchor.pointerX,
        top: pageTop + anchor.pageY * size.scale - anchor.pointerY,
        behavior: 'auto',
      });
      zoomAnchorRef.current = null;
    });

    return () => window.cancelAnimationFrame(frame);
  }, [pageSizes, zoom]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const handleTrackpadZoom = (event: WheelEvent) => {
      // Chromium reports macOS trackpad pinch gestures as a ctrl-modified wheel event.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();

      const scrollerRectangle = scroller.getBoundingClientRect();
      const pages = [...pageRefs.current.entries()];
      const target = pages.find(([, page]) => {
        const rectangle = page.getBoundingClientRect();
        return event.clientY >= rectangle.top && event.clientY <= rectangle.bottom;
      }) ?? pages.reduce<[number, HTMLDivElement] | null>((nearest, entry) => {
        if (!nearest) return entry;
        const distance = Math.abs(entry[1].getBoundingClientRect().top - event.clientY);
        const nearestDistance = Math.abs(nearest[1].getBoundingClientRect().top - event.clientY);
        return distance < nearestDistance ? entry : nearest;
      }, null);
      if (!target) return;
      const [anchorPageNumber, page] = target;
      const pageRectangle = page.getBoundingClientRect();
      const size = pageSizes[anchorPageNumber];
      if (!size) return;
      const scale = zoom / 100;
      zoomAnchorRef.current = {
        pageNumber: anchorPageNumber,
        pageX: Math.min(size.width / scale, Math.max(0, (event.clientX - pageRectangle.left) / scale)),
        pageY: Math.min(size.height / scale, Math.max(0, (event.clientY - pageRectangle.top) / scale)),
        pointerX: event.clientX - scrollerRectangle.left,
        pointerY: event.clientY - scrollerRectangle.top,
      };

      setZoom((current) => clampZoom(current * Math.exp(-event.deltaY * 0.012)));
    };

    scroller.addEventListener('wheel', handleTrackpadZoom, { passive: false });
    return () => scroller.removeEventListener('wheel', handleTrackpadZoom);
  }, [pageSizes, zoom]);

  const fitWidth = () => {
    if (!document || !scrollerRef.current) return;
    void document.getPage(pageNumber).then((page) => {
      const baseViewport = page.getViewport({ scale: 1 });
      setZoom(clampZoom(((scrollerRef.current!.clientWidth - 56) / baseViewport.width) * 100));
    });
  };

  return (
    <section className="pdf-preview-panel">
      <div className="panel-toolbar pdf-toolbar">
        {!readOnly && <div className="pdf-primary-actions">
          <button type="button" onClick={() => void downloadPdf()} disabled={!data || action === 'downloading' || action === 'exporting'} title="Save a copy of this PDF">
            {action === 'downloading' ? <LoaderCircle className="is-spinning" size={13} /> : action === 'downloaded' ? <Check size={13} /> : <Download size={13} />}
            <span>{action === 'downloaded' ? 'Downloaded' : 'Download'}</span>
          </button>
          <button className="pdf-export-button" type="button" onClick={() => { setExportTitle(title); setExportTopic(''); setExportTopicMenuOpen(false); setActionError(null); setExportDialogOpen(true); }} disabled={!data || action === 'downloading' || action === 'exporting'} title="Export this PDF to Papers › Worksheets">
            {action === 'exported' ? <Check size={13} /> : <FolderInput size={13} />}
            <span>{action === 'exported' ? 'Exported' : 'Export'}</span>
          </button>
          {compiling && <span className="compile-spinner" />}
          {actionError && <span className="pdf-action-error" title={actionError}>Export failed</span>}
        </div>}
        <div className="pdf-controls">
          <button type="button" onClick={() => scrollToPage(Math.max(1, pageNumber - 1))} disabled={pageNumber <= 1} title="Previous page">
            <ChevronLeft size={14} />
          </button>
          <span>Page {pageNumber} / {document?.numPages ?? 0}</span>
          <button type="button" onClick={() => scrollToPage(Math.min(document?.numPages ?? pageNumber, pageNumber + 1))} disabled={!document || pageNumber >= document.numPages} title="Next page">
            <ChevronRight size={14} />
          </button>
          <span className="pdf-toolbar-divider" />
          <button type="button" onClick={() => setZoom((value) => clampZoom(value - 10))}><Minus size={13} /></button>
          <span className="pdf-zoom-value" title="Pinch with your trackpad to zoom">{Math.round(zoom)}%</span>
          <button type="button" onClick={() => setZoom((value) => clampZoom(value + 10))}><Plus size={13} /></button>
          <button type="button" onClick={fitWidth} title="Fit width"><Maximize2 size={13} /></button>
        </div>
      </div>
      <div className="pdf-scroller" ref={scrollerRef}>
        {data && document ? (
          <div className="pdf-pages">
            {Array.from({ length: document.numPages }, (_, index) => (
              <ContinuousPdfPage
                document={document}
                pageNumber={index + 1}
                zoom={zoom}
                syncTarget={syncTarget}
                setPageRef={setPageRef}
                onPageSize={updatePageSize}
                onInverseSync={onInverseSync}
                key={index + 1}
              />
            ))}
          </div>
        ) : (
          <div className="pdf-empty-state">
            <FileOutput size={25} />
            <strong>{compiling ? 'Compiling locally…' : 'No PDF yet'}</strong>
            <span>Compile the project to create a preview.</span>
          </div>
        )}
      </div>

      {exportDialogOpen && (
        <div className="dialog-backdrop worksheet-export-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && action !== 'exporting') { setExportTopicMenuOpen(false); setExportDialogOpen(false); } }}>
          <form className="papers-export-dialog worksheet-export-dialog" onSubmit={(event) => { event.preventDefault(); void exportToPapers(); }}>
            <header>
              <div><span>EXPORT WORKSHEET</span><h2>Describe this worksheet</h2><p>Choose how it will appear in Papers.</p></div>
              <button type="button" aria-label="Close export dialog" disabled={action === 'exporting'} onClick={() => { setExportTopicMenuOpen(false); setExportDialogOpen(false); }}><X size={15} /></button>
            </header>
            <div className="worksheet-export-fields">
              <label><span>Title</span><input autoFocus value={exportTitle} onChange={(event) => setExportTitle(event.target.value)} maxLength={100} placeholder="Worksheet title" /></label>
              <label><span>Part IA paper</span><div className={`worksheet-topic-picker ${exportTopicMenuOpen ? 'is-open' : ''}`} ref={exportTopicPickerRef}>
                <button type="button" aria-haspopup="listbox" aria-expanded={exportTopicMenuOpen} onClick={() => setExportTopicMenuOpen((open) => !open)}>
                  <Tags size={14} />
                  <span><strong>{exportTopic || 'Select a Part IA paper'}</strong><small>{selectedPaperGroup?.description ?? 'Use the main 1P1–1P4 category'}</small></span>
                  <ChevronDown size={14} />
                </button>
                {exportTopicMenuOpen && <div className="worksheet-topic-menu" role="listbox" aria-label="Part IA worksheet paper categories">
                  <header><strong>Part IA paper</strong><span>Choose one main category</span></header>
                  {worksheetPaperGroups.map((group) => <section className="worksheet-topic-group" key={group.paper}>
                    <div className="worksheet-topic-group-heading"><span>{group.paper}</span><div><strong>{group.description}</strong><small>Main category</small></div></div>
                    <div className="worksheet-topic-options">
                      <button className={exportTopic === group.paper ? 'is-selected' : ''} type="button" role="option" aria-selected={exportTopic === group.paper} onClick={() => { setExportTopic(group.paper); setExportTopicMenuOpen(false); }}><span>Classify as {group.paper}</span>{exportTopic === group.paper && <Check size={13} />}</button>
                    </div>
                  </section>)}
                  <section className="worksheet-topic-general"><button className={exportTopic === 'General' ? 'is-selected' : ''} type="button" role="option" aria-selected={exportTopic === 'General'} onClick={() => { setExportTopic('General'); setExportTopicMenuOpen(false); }}><span><strong>General</strong><small>Not tied to a single Part IA paper</small></span>{exportTopic === 'General' && <Check size={13} />}</button></section>
                </div>}
              </div></label>
            </div>
            {actionError && <div className="new-project-error">{actionError}</div>}
            <footer><button className="secondary-action" type="button" disabled={action === 'exporting'} onClick={() => { setExportTopicMenuOpen(false); setExportDialogOpen(false); }}>Cancel</button><button className="primary-action" type="submit" disabled={!exportTitle.trim() || !exportTopic || action === 'exporting'}>{action === 'exporting' ? <><LoaderCircle className="is-spinning" size={13} />Exporting…</> : 'Export worksheet'}</button></footer>
          </form>
        </div>
      )}
    </section>
  );
}

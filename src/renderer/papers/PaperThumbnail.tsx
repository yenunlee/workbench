import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import type { AcademicPaper, WorksheetRecord } from '../../shared/latex-types';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type PaperThumbnailProps = {
  paper?: AcademicPaper;
  worksheet?: WorksheetRecord;
  width?: number;
};

export function PaperThumbnail({ paper, worksheet, width = 158 }: PaperThumbnailProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px' },
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { cancel: () => void } | null = null;
    let loadingTask: ReturnType<typeof getDocument> | null = null;
    const readPdf = paper
      ? window.workbench.papers.readPdf(paper.relativePath)
      : worksheet
        ? window.workbench.papers.readWorksheetPdf(worksheet.id)
        : Promise.reject(new Error('No PDF source was provided.'));
    void readPdf
      .then((data) => {
        loadingTask = getDocument({ data: new Uint8Array(data).slice() });
        return loadingTask.promise;
      })
      .then((document) => document.getPage(1))
      .then((page) => {
        if (cancelled || !canvasRef.current) return;
        const base = page.getViewport({ scale: 1 });
        const displayWidth = width;
        const scale = displayWidth / base.width;
        const outputScale = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
        const displayViewport = page.getViewport({ scale });
        const renderViewport = page.getViewport({ scale: scale * outputScale });
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) return;
        canvas.width = Math.ceil(renderViewport.width);
        canvas.height = Math.ceil(renderViewport.height);
        canvas.style.width = `${displayViewport.width}px`;
        canvas.style.height = `${displayViewport.height}px`;
        const nextRenderTask = page.render({ canvas, canvasContext: context, viewport: renderViewport });
        renderTask = nextRenderTask;
        return nextRenderTask.promise;
      })
      .catch((error: unknown) => {
        if (!cancelled && (error as { name?: string }).name !== 'RenderingCancelledException') setFailed(true);
      });
    return () => {
      cancelled = true;
      renderTask?.cancel();
      void loadingTask?.destroy();
    };
  }, [paper?.relativePath, visible, width, worksheet?.id]);

  return (
    <div className="paper-thumbnail" ref={hostRef} style={{ width, minHeight: Math.round(width * 1.414) }}>
      <canvas ref={canvasRef} />
      {!visible && <span className="paper-thumbnail-shimmer" />}
      {failed && <span className="paper-thumbnail-error">Preview unavailable</span>}
    </div>
  );
}

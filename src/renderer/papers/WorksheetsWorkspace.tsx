import {
  Check,
  FileCode2,
  FileText,
  FolderOpen,
  LoaderCircle,
  Search,
  Tags,
  Trash2,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useState } from 'react';
import type { WorksheetRecord } from '../../shared/latex-types';
import { PaperThumbnail } from './PaperThumbnail';

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(timestamp);
}

export function WorksheetsWorkspace({ sidebarToggle, onEditSource }: { sidebarToggle?: React.ReactNode; onEditSource: (worksheet: WorksheetRecord) => Promise<void> }) {
  const [worksheets, setWorksheets] = useState<WorksheetRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const refresh = async () => {
    try {
      setWorksheets(await window.workbench.papers.listWorksheets());
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const categories = useMemo(
    () => [...new Set(worksheets.map((worksheet) => worksheet.category))].sort(),
    [worksheets],
  );
  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return worksheets.filter((worksheet) => {
      if (category !== 'all' && worksheet.category !== category) return false;
      return !normalizedQuery || `${worksheet.title} ${worksheet.category} ${worksheet.sourceProject}`.toLowerCase().includes(normalizedQuery);
    });
  }, [category, query, worksheets]);
  const groups = useMemo(() => {
    const grouped = new Map<string, WorksheetRecord[]>();
    for (const worksheet of filtered) grouped.set(worksheet.category, [...(grouped.get(worksheet.category) ?? []), worksheet]);
    return [...grouped].map(([topic, items]) => ({ topic, worksheets: items }));
  }, [filtered]);

  const saveCategory = async (worksheet: WorksheetRecord, nextCategory: string) => {
    const normalized = nextCategory.trim().replace(/\s+/g, ' ') || 'Uncategorized';
    if (normalized === worksheet.category || busyId) return;
    setBusyId(worksheet.id);
    setError(null);
    try {
      const updated = await window.workbench.papers.categorizeWorksheet(worksheet.id, normalized);
      setWorksheets((current) => current.map((item) => item.id === updated.id ? updated : item));
      setSavedId(worksheet.id);
      window.setTimeout(() => setSavedId((current) => current === worksheet.id ? null : current), 1400);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyId(null);
    }
  };

  const removeWorksheet = async (worksheet: WorksheetRecord) => {
    if (busyId || !window.confirm(`Delete “${worksheet.title}” from Worksheets? This deletes the local PDF, but keeps its Studio source project.`)) return;
    setBusyId(worksheet.id);
    setError(null);
    try {
      await window.workbench.papers.deleteWorksheet(worksheet.id);
      setWorksheets((current) => current.filter((item) => item.id !== worksheet.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyId(null);
    }
  };

  const editWorksheetSource = async (worksheet: WorksheetRecord) => {
    if (busyId) return;
    setBusyId(worksheet.id);
    setError(null);
    try {
      await onEditSource(worksheet);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusyId(null);
    }
  };

  const handleCategoryKeyDown = (event: KeyboardEvent<HTMLInputElement>, worksheet: WorksheetRecord) => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    }
    if (event.key === 'Escape') {
      event.currentTarget.value = worksheet.category;
      event.currentTarget.blur();
    }
  };

  return (
    <section className="papers-workspace worksheets-workspace">
      <header className="papers-titlebar drag-region">{sidebarToggle}<span>Papers · Worksheets</span></header>
      <main className="papers-main">
        <div className="papers-heading">
          <div>
            <span className="papers-eyebrow">Your exported LaTeX documents</span>
            <h1>Worksheets</h1>
            <p>{worksheets.length} {worksheets.length === 1 ? 'worksheet' : 'worksheets'} stored locally in Papers</p>
          </div>
          <div className="papers-heading-actions">
            <button className="secondary-action" type="button" onClick={() => void window.workbench.papers.revealWorksheets()}><FolderOpen size={14} />Open folder</button>
          </div>
        </div>

        <div className="papers-controls worksheets-controls">
          <label className="papers-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search worksheets" /></label>
          <label className="worksheets-category-filter">
            <Tags size={14} />
            <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by topic">
              <option value="all">All topics</option>
              {categories.map((value) => <option value={value} key={value}>{value}</option>)}
            </select>
          </label>
          <span className="papers-control-count">{filtered.length} results</span>
        </div>

        {error && <div className="papers-error">{error}</div>}

        <div className="papers-results worksheets-paper-results">
          {groups.map((group) => (
            <section className="paper-group" key={group.topic}>
              <div className="paper-group-heading"><h2>{group.topic}</h2><span>{group.worksheets.length} {group.worksheets.length === 1 ? 'worksheet' : 'worksheets'}</span></div>
              <div className="paper-card-strip">
                {group.worksheets.map((worksheet) => (
                  <article className="paper-card worksheet-paper-card" key={worksheet.id}>
                    <button className="paper-cover-button" type="button" onClick={() => void window.workbench.papers.openWorksheet(worksheet.id)} title="Open PDF">
                      <span className="paper-cover-badge">{worksheet.category}</span>
                      <PaperThumbnail worksheet={worksheet} />
                    </button>
                    <button className="worksheet-paper-delete" type="button" aria-label={`Delete ${worksheet.title}`} title="Delete worksheet" disabled={busyId === worksheet.id} onClick={() => void removeWorksheet(worksheet)}><Trash2 size={13} /></button>
                    <button className="paper-card-title" type="button" onClick={() => void window.workbench.papers.openWorksheet(worksheet.id)}>{worksheet.title}</button>
                    <div className="paper-card-meta worksheet-card-meta">
                      <span>{formatDate(worksheet.createdAt)}</span><span>{formatFileSize(worksheet.size)}</span>
                      <button className="worksheet-edit-source" type="button" disabled={busyId === worksheet.id} onClick={() => void editWorksheetSource(worksheet)} title={`Edit ${worksheet.sourceProject} in Studio`}>
                        {busyId === worksheet.id ? <LoaderCircle className="is-spinning" size={11} /> : <FileCode2 size={11} />}
                        Edit TeX
                      </button>
                    </div>
                    <label className="worksheet-category-editor">
                      <Tags size={12} />
                      <input key={`${worksheet.id}-${worksheet.category}`} defaultValue={worksheet.category} maxLength={64} aria-label={`Topic for ${worksheet.title}`} onBlur={(event) => void saveCategory(worksheet, event.currentTarget.value)} onKeyDown={(event) => handleCategoryKeyDown(event, worksheet)} />
                      {busyId === worksheet.id ? <LoaderCircle className="is-spinning" size={12} /> : savedId === worksheet.id ? <Check size={12} /> : null}
                    </label>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        {loaded && !filtered.length && (
          <div className="papers-empty">
            <FileText size={24} />
            <strong>{worksheets.length ? 'No matching worksheets' : 'No worksheets yet'}</strong>
            <span>{worksheets.length ? 'Try clearing the search or topic filter.' : 'Export a compiled PDF from Studio to add it here.'}</span>
          </div>
        )}
      </main>
    </section>
  );
}

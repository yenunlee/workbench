import { Check, FileCode2, FolderOpen, Grid2X2, List, LoaderCircle, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import type { LatexProjectSummary } from '../../shared/latex-types';
import { useLatexWorkspace } from './LatexWorkspaceContext';
import { ProjectPdfThumbnail } from './ProjectPdfThumbnail';
import { TexMark } from './TexMark';

function formatLastOpened(timestamp: number) {
  const elapsed = Date.now() - timestamp;
  const day = 24 * 60 * 60 * 1000;
  if (elapsed < day) return 'Today';
  if (elapsed < day * 2) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(timestamp);
}

export function LatexProjectLibrary({
  sidebarToggle,
  onNewProject,
  onOpenFolder,
  onOpenEditor,
}: {
  sidebarToggle?: ReactNode;
  onNewProject: () => void;
  onOpenFolder: () => void;
  onOpenEditor: () => void;
}) {
  const { project, projects, switchProject, updateProjectInfo, deleteProject } = useLatexWorkspace();
  const [query, setQuery] = useState('');
  const [busyRoot, setBusyRoot] = useState<string | null>(null);
  const [menuRoot, setMenuRoot] = useState<string | null>(null);
  const [editingProject, setEditingProject] = useState<LatexProjectSummary | null>(null);
  const [deletingProject, setDeletingProject] = useState<LatexProjectSummary | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'list'>('preview');
  const filteredProjects = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return projects;
    return projects.filter((candidate) =>
      `${candidate.name} ${candidate.documentTitle} ${candidate.root}`.toLowerCase().includes(normalized),
    );
  }, [projects, query]);

  useEffect(() => {
    if (!menuRoot) return;
    const closeMenu = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest(`[data-project-menu="${CSS.escape(menuRoot)}"]`)) setMenuRoot(null);
    };
    window.addEventListener('mousedown', closeMenu);
    return () => window.removeEventListener('mousedown', closeMenu);
  }, [menuRoot]);

  const openProject = async (root: string) => {
    setBusyRoot(root);
    setError(null);
    try {
      await switchProject(root);
      onOpenEditor();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyRoot(null);
    }
  };

  const beginEdit = (candidate: LatexProjectSummary) => {
    setMenuRoot(null);
    setEditingProject(candidate);
    setNameDraft(candidate.name);
    setTitleDraft(candidate.documentTitle);
    setError(null);
  };

  const saveProjectInfo = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingProject || !nameDraft.trim() || !titleDraft.trim() || busyRoot) return;
    setBusyRoot(editingProject.root);
    setError(null);
    try {
      await updateProjectInfo(editingProject.root, nameDraft, titleDraft);
      setEditingProject(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyRoot(null);
    }
  };

  const confirmDelete = async () => {
    if (!deletingProject || busyRoot) return;
    setBusyRoot(deletingProject.root);
    setError(null);
    try {
      await deleteProject(deletingProject.root);
      setDeletingProject(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyRoot(null);
    }
  };

  return (
    <section className="project-library">
      <header className="project-library-titlebar drag-region">{sidebarToggle}<span>Studio projects</span></header>
      <div className="project-library-content">
        <div className="project-library-heading">
          <div><div><h1>Projects</h1><p>Your local LaTeX workspaces, ready to compile.</p></div></div>
          <div className="project-library-actions">
            <button type="button" className="secondary-action" onClick={onOpenFolder}><FolderOpen size={15} />Open folder</button>
            <button type="button" className="primary-action" onClick={onNewProject}><Plus size={16} />New project</button>
          </div>
        </div>

        <div className="project-library-toolbar">
          <label><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects" /></label>
          <div className="project-library-toolbar-meta">
            <span>{filteredProjects.length} {filteredProjects.length === 1 ? 'project' : 'projects'}</span>
            <div className="papers-view-switch" role="tablist" aria-label="Project view">
              <button className={viewMode === 'preview' ? 'active' : ''} type="button" role="tab" aria-selected={viewMode === 'preview'} onClick={() => setViewMode('preview')}><Grid2X2 size={13} />Preview</button>
              <button className={viewMode === 'list' ? 'active' : ''} type="button" role="tab" aria-selected={viewMode === 'list'} onClick={() => setViewMode('list')}><List size={13} />List</button>
            </div>
          </div>
        </div>

        {error && <div className="project-library-error">{error}</div>}

        <div className={viewMode === 'preview' ? 'project-preview-grid' : 'project-list'} role="list">
          {filteredProjects.map((candidate) => {
            const active = candidate.root === project?.root;
            const busy = busyRoot === candidate.root;
            return viewMode === 'preview' ? (
              <article className={`project-preview-card ${active ? 'project-preview-card--active' : ''}`} role="listitem" key={candidate.root} data-project-menu={candidate.root}>
                <button className="project-preview-cover" type="button" onClick={() => void openProject(candidate.root)} disabled={busy}>
                  {active && <span className="project-preview-current"><Check size={11} />Current</span>}
                  {!candidate.pdfAvailable && <span className="project-preview-source-only">Source only</span>}
                  <ProjectPdfThumbnail project={candidate} />
                </button>
                <div className="project-preview-heading-row">
                  <button className="project-preview-title" type="button" onClick={() => void openProject(candidate.root)} disabled={busy}>{busy ? 'Working…' : candidate.name}</button>
                  <div className="project-preview-more">
                    <button type="button" aria-label={`Project actions for ${candidate.name}`} aria-expanded={menuRoot === candidate.root} onClick={() => setMenuRoot((current) => current === candidate.root ? null : candidate.root)}><MoreHorizontal size={15} /></button>
                    {menuRoot === candidate.root && <div role="menu">
                      <button type="button" role="menuitem" onClick={() => beginEdit(candidate)}><Pencil size={13} />Edit info</button>
                      <button className="is-destructive" type="button" role="menuitem" onClick={() => { setMenuRoot(null); setDeletingProject(candidate); setError(null); }}><Trash2 size={13} />Move to Trash</button>
                    </div>}
                  </div>
                </div>
                <p className="project-preview-document-title">{candidate.documentTitle}</p>
                <div className="project-preview-meta"><span>{candidate.fileCount} {candidate.fileCount === 1 ? 'file' : 'files'}</span><span>{formatLastOpened(candidate.lastOpenedAt)}</span></div>
              </article>
            ) : (
              <div className={`project-list-row ${active ? 'project-list-row--active' : ''}`} role="listitem" key={candidate.root}>
                <button className="project-list-open" type="button" onClick={() => void openProject(candidate.root)} disabled={busy}>
                  <span className="project-list-icon"><FileCode2 size={17} /></span>
                  <span className="project-list-copy"><strong>{candidate.name}</strong><small>{candidate.documentTitle}</small><em>{candidate.root}</em></span>
                  <span className="project-list-meta">{candidate.fileCount} {candidate.fileCount === 1 ? 'file' : 'files'}</span>
                  <span className="project-list-date">{busy ? 'Working…' : formatLastOpened(candidate.lastOpenedAt)}</span>
                  {active ? <span className="project-current"><Check size={12} />Current</span> : <span className="project-open-label">Open</span>}
                </button>
                <div className="project-list-more" data-project-menu={candidate.root}>
                  <button type="button" aria-label={`Project actions for ${candidate.name}`} aria-expanded={menuRoot === candidate.root} onClick={() => setMenuRoot((current) => current === candidate.root ? null : candidate.root)}><MoreHorizontal size={15} /></button>
                  {menuRoot === candidate.root && <div role="menu">
                    <button type="button" role="menuitem" onClick={() => beginEdit(candidate)}><Pencil size={13} />Edit info</button>
                    <button className="is-destructive" type="button" role="menuitem" onClick={() => { setMenuRoot(null); setDeletingProject(candidate); setError(null); }}><Trash2 size={13} />Move to Trash</button>
                  </div>}
                </div>
              </div>
            );
          })}
          {!filteredProjects.length && <div className="project-list-empty"><TexMark /><strong>No projects found</strong><span>Open a folder or create a project to begin.</span></div>}
        </div>
      </div>

      {editingProject && <div className="dialog-backdrop project-info-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busyRoot) setEditingProject(null); }}>
        <form className="project-info-dialog" onSubmit={(event) => void saveProjectInfo(event)}>
          <header><div><span>PROJECT INFO</span><h2>Edit project</h2><p>Update the folder name and document title.</p></div><button type="button" aria-label="Close project editor" disabled={Boolean(busyRoot)} onClick={() => setEditingProject(null)}><X size={15} /></button></header>
          <label><span>Project name</span><input autoFocus value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} maxLength={80} /></label>
          <label><span>Document title</span><input value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} maxLength={100} /></label>
          <small>{editingProject.root}</small>
          {error && <div className="new-project-error">{error}</div>}
          <footer><button className="secondary-action" type="button" disabled={Boolean(busyRoot)} onClick={() => setEditingProject(null)}>Cancel</button><button className="primary-action" type="submit" disabled={!nameDraft.trim() || !titleDraft.trim() || Boolean(busyRoot)}>{busyRoot ? <><LoaderCircle size={13} />Saving…</> : 'Save changes'}</button></footer>
        </form>
      </div>}

      {deletingProject && <div className="dialog-backdrop project-delete-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busyRoot) setDeletingProject(null); }}>
        <section className="project-delete-dialog" role="alertdialog" aria-modal="true" aria-label={`Move ${deletingProject.name} to Trash`}>
          <span className="project-delete-icon"><Trash2 size={18} /></span>
          <h2>Move “{deletingProject.name}” to Trash?</h2>
          <p>The entire project folder and its files will move to macOS Trash. You can recover it from there.</p>
          {deletingProject.root === project?.root && <div className="project-delete-note">This is the current project. Studio will open another project automatically.</div>}
          {error && <div className="new-project-error">{error}</div>}
          <footer><button className="secondary-action" type="button" disabled={Boolean(busyRoot)} onClick={() => setDeletingProject(null)}>Cancel</button><button className="project-delete-confirm" type="button" disabled={Boolean(busyRoot)} onClick={() => void confirmDelete()}>{busyRoot ? <><LoaderCircle size={13} />Moving…</> : <><Trash2 size={13} />Move to Trash</>}</button></footer>
        </section>
      </div>}
    </section>
  );
}

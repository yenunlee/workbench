import {
  ArrowUp,
  BookOpenText,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Database,
  FilePlus2,
  FileText,
  Files,
  FolderKanban,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  GitBranch,
  LayoutGrid,
  ListTree,
  MessageSquareText,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  X,
} from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { LatexFileTree } from './latex/LatexFileTree';
import { LatexProjectLibrary } from './latex/LatexProjectLibrary';
import { LatexStudio } from './latex/LatexStudio';
import { LatexWorkspaceProvider, useLatexWorkspace } from './latex/LatexWorkspaceContext';
import { TexMark } from './latex/TexMark';
import { PapersWorkspace, type PapersSection } from './papers/PapersWorkspace';
import { PartIaSyllabus } from './papers/PartIaSyllabus';
import { WorksheetsWorkspace } from './papers/WorksheetsWorkspace';
import type { WorksheetRecord } from '../shared/latex-types';
import { CodexSidebarToggleIcon } from './icons/CodexSidebarToggleIcon';

type Thread = { id: number; title: string; age: string };
type AppMode = 'agent' | 'studio' | 'papers';

const papersSectionMemoryKey = 'workbench.papers.section.v1';
const papersSections: PapersSection[] = ['syllabus', 'library', 'practice', 'database', 'worksheets'];

function readPapersSection(): PapersSection {
  try {
    const saved = window.localStorage.getItem(papersSectionMemoryKey) as PapersSection | null;
    return saved && papersSections.includes(saved) ? saved : 'library';
  } catch {
    return 'library';
  }
}

const initialThreads: Thread[] = [
  { id: 1, title: 'Plan the desktop architecture', age: 'Now' },
  { id: 2, title: 'Inspect the application shell', age: '1d' },
  { id: 3, title: 'Build a local document pipeline', age: '2d' },
];

const IconButton = ({ label, children, onClick, disabled = false }: { label: string; children: ReactNode; onClick?: () => void; disabled?: boolean }) => (
  <button className="icon-button" type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
    {children}
  </button>
);

function WorkbenchApp() {
  const latex = useLatexWorkspace();
  const [mode, setMode] = useState<AppMode>('studio');
  const [studioView, setStudioView] = useState<'projects' | 'editor'>('editor');
  const [papersSection, setPapersSection] = useState<PapersSection>(readPapersSection);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectError, setNewProjectError] = useState<string | null>(null);
  const [creatingProject, setCreatingProject] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(275);
  const [draft, setDraft] = useState('');
  const [threads, setThreads] = useState(initialThreads);
  const [activeThread, setActiveThread] = useState<number | null>(null);
  const [projectOpen, setProjectOpen] = useState(true);
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>('system');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const resizeState = useRef<{ startX: number; startWidth: number } | null>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);
  const projectMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(papersSectionMemoryKey, papersSection);
    } catch {
      // The current section still remains in React state for this session.
    }
  }, [papersSection]);

  const newThread = () => {
    setActiveThread(null);
    setDraft('');
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setSidebarOpen((open) => !open);
      }
      if (mode === 'agent' && event.metaKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        newThread();
      }
    };
    const onMouseDown = (event: MouseEvent) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(event.target as Node)) setModeMenuOpen(false);
      if (projectMenuRef.current && !projectMenuRef.current.contains(event.target as Node)) setProjectMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [mode]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const onMouseMove = (event: MouseEvent) => {
      if (!resizeState.current) return;
      const nextWidth = resizeState.current.startWidth + event.clientX - resizeState.current.startX;
      setSidebarWidth(Math.min(420, Math.max(230, nextWidth)));
    };
    const onMouseUp = () => {
      resizeState.current = null;
      document.body.classList.remove('is-resizing');
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = draft.trim();
    if (!value) return;
    const thread = { id: Date.now(), title: value.length > 42 ? `${value.slice(0, 42)}…` : value, age: 'Now' };
    setThreads((current) => [thread, ...current]);
    setActiveThread(thread.id);
    setDraft('');
  };

  const cycleTheme = () => {
    setTheme((current) => (current === 'system' ? 'dark' : current === 'dark' ? 'light' : 'system'));
  };

  const openProjectFolder = async () => {
    if (await latex.openProject()) setStudioView('editor');
  };

  const openNewProject = () => {
    setNewProjectName('');
    setNewProjectError(null);
    setNewProjectOpen(true);
  };

  const submitNewProject = async (event: FormEvent) => {
    event.preventDefault();
    if (!newProjectName.trim() || creatingProject) return;
    setCreatingProject(true);
    setNewProjectError(null);
    try {
      await latex.createProject(newProjectName);
      setNewProjectOpen(false);
      setStudioView('editor');
    } catch (reason) {
      setNewProjectError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setCreatingProject(false);
    }
  };

  const chooseProject = async (root: string) => {
    setProjectMenuOpen(false);
    await latex.switchProject(root);
    setStudioView('editor');
  };

  const editWorksheetSource = async (worksheet: WorksheetRecord) => {
    const matchingProject = latex.projects.find((project) => project.name === worksheet.sourceProject);
    const sourceRoot = worksheet.sourceRoot ?? matchingProject?.root;
    const sourceEntryFile = worksheet.sourceEntryFile ?? matchingProject?.entryFile;
    if (!sourceRoot) {
      throw new Error(`The original Studio project “${worksheet.sourceProject}” is no longer available.`);
    }
    await latex.switchProject(sourceRoot);
    if (sourceEntryFile) await latex.openFile(sourceEntryFile);
    setMode('studio');
    setStudioView('editor');
  };

  const sidebarToggle = (
    <button
      className="codex-sidebar-toggle no-drag"
      type="button"
      aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
      title={`${sidebarOpen ? 'Hide' : 'Show'} sidebar · ⌘B`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setSidebarOpen((open) => !open);
      }}
    >
      <span className="codex-sidebar-toggle-visual">
        <CodexSidebarToggleIcon sidebarOpen={sidebarOpen} />
      </span>
    </button>
  );

  return (
    <div className={`app-shell ${sidebarOpen ? '' : 'app-shell--sidebar-collapsed'}`}>
      <aside className={`sidebar ${sidebarOpen ? '' : 'sidebar--closed'}`} style={{ width: sidebarOpen ? sidebarWidth : 0 }}>
        <div className="sidebar-titlebar drag-region">
          {sidebarOpen && sidebarToggle}
          <div className="mode-switch-wrap no-drag" ref={modeMenuRef}>
            <button className={`mode-switch-trigger ${mode === 'agent' ? 'mode-switch-trigger--agent' : ''}`} type="button" aria-expanded={modeMenuOpen} onClick={() => setModeMenuOpen((open) => !open)}>
              {mode !== 'agent' && (
                <span className={`workbench-glyph ${mode === 'studio' ? 'workbench-glyph--tex' : 'workbench-glyph--papers'}`}>
                  {mode === 'studio' ? <TexMark compact /> : <BookOpenText size={15} />}
                </span>
              )}
              <strong>{mode === 'agent' ? 'Agent' : mode === 'studio' ? 'Studio' : 'Papers'}</strong>
              <ChevronDown size={14} />
            </button>
            {modeMenuOpen && (
              <div className="mode-menu">
                <div className="mode-menu-brand">Workbench</div>
                <button type="button" onClick={() => { setMode('studio'); setModeMenuOpen(false); }}>
                  <span><strong>Studio</strong><small>Write, typeset, and explore</small></span>
                  {mode === 'studio' && <Check size={17} />}
                </button>
                <button type="button" onClick={() => { setMode('papers'); setModeMenuOpen(false); }}>
                  <span><strong>Papers</strong><small>Search, arrange, and transcribe</small></span>
                  {mode === 'papers' && <Check size={17} />}
                </button>
              </div>
            )}
          </div>
          <div className="sidebar-title-actions no-drag">
            <IconButton label="Search"><Search size={16} /></IconButton>
          </div>
        </div>

        <div className="sidebar-body">
          {mode === 'agent' ? (
            <>
              <nav className="primary-navigation" aria-label="Agent navigation">
                <button className="nav-row nav-row--strong" type="button" onClick={newThread}>
                  <SquarePen size={16} /><span>New thread</span><span className="shortcut">⌘ N</span>
                </button>
                <button className="nav-row" type="button"><Clock3 size={16} /><span>Automations</span></button>
                <button className="nav-row" type="button"><Sparkles size={16} /><span>Skills</span></button>
              </nav>
              <div className="sidebar-scroll">
                <section className="sidebar-section">
                  <div className="section-heading"><span>Chats</span><button type="button" aria-label="Chat actions"><MoreHorizontal size={14} /></button></div>
                  <div className="thread-list">
                    {threads.map((thread) => (
                      <button className={`thread-row ${activeThread === thread.id ? 'thread-row--active' : ''}`} type="button" key={thread.id} onClick={() => setActiveThread(thread.id)}>
                        <span>{thread.title}</span><span className="thread-age">{thread.age}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section className="sidebar-section projects-section">
                  <button className="section-heading section-heading--button" type="button" onClick={() => setProjectOpen(!projectOpen)}>
                    <span>Projects</span>{projectOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                  {projectOpen && <div className="project-tree"><button className="nav-row project-row" type="button"><FolderGit2 size={15} /><span>Local workspace</span></button></div>}
                </section>
              </div>
            </>
          ) : mode === 'studio' ? (
            <>
              <nav className="primary-navigation studio-navigation" aria-label="Studio navigation">
                <button className={`nav-row nav-row--strong ${studioView === 'projects' ? 'nav-row--active' : ''}`} type="button" onClick={() => setStudioView('projects')}>
                  <LayoutGrid size={16} /><span>All projects</span>
                </button>
                <button className="nav-row" type="button" onClick={openNewProject}>
                  <FolderPlus size={16} /><span>New project</span>
                </button>
                <button className="nav-row" type="button" onClick={() => void openProjectFolder()}>
                  <FolderOpen size={16} /><span>Open folder</span>
                </button>
              </nav>
              <div className="studio-project-heading" ref={projectMenuRef}>
                <button type="button" className="studio-project-name" disabled={!latex.project} onClick={() => setProjectMenuOpen((open) => !open)} title={latex.project ? 'Switch project' : 'No project selected'}>
                  <span>{latex.project?.name ?? 'No project'}</span>{latex.project && <ChevronDown size={13} />}
                </button>
                <div className="studio-project-actions">
                  <IconButton label="New file" disabled={!latex.project} onClick={() => void latex.createEntry('file')}><FilePlus2 size={14} /></IconButton>
                  <IconButton label="New folder" disabled={!latex.project} onClick={() => void latex.createEntry('directory')}><FolderPlus size={14} /></IconButton>
                </div>
                {projectMenuOpen && (
                  <div className="project-switcher-menu">
                    <div className="project-switcher-label">Projects</div>
                    <div className="project-switcher-list">
                      {latex.projects.slice(0, 8).map((project) => (
                        <button type="button" key={project.root} onClick={() => void chooseProject(project.root)} title={project.root}>
                          <span className="project-switcher-icon"><TexMark compact /></span>
                          <span><strong>{project.name}</strong><small>{project.fileCount} {project.fileCount === 1 ? 'file' : 'files'}</small></span>
                          {project.root === latex.project?.root && <Check size={14} />}
                        </button>
                      ))}
                    </div>
                    <div className="project-switcher-actions">
                      <button type="button" onClick={() => { setProjectMenuOpen(false); setStudioView('projects'); }}><LayoutGrid size={14} />All projects</button>
                      <button type="button" onClick={() => { setProjectMenuOpen(false); openNewProject(); }}><Plus size={14} />New project</button>
                    </div>
                  </div>
                )}
              </div>
              <div className="sidebar-scroll studio-file-scroll"><LatexFileTree /></div>
            </>
          ) : (
            <>
              <nav className="primary-navigation papers-navigation" aria-label="Papers navigation">
                <button className={`nav-row ${papersSection === 'syllabus' ? 'nav-row--active' : ''}`} type="button" onClick={() => setPapersSection('syllabus')}><ListTree size={16} /><span>Part IA syllabus</span></button>
                <button className={`nav-row ${papersSection === 'library' ? 'nav-row--active' : ''}`} type="button" onClick={() => setPapersSection('library')}><BookOpenText size={16} /><span>Part IA library</span></button>
                <button className={`nav-row ${papersSection === 'practice' ? 'nav-row--active' : ''}`} type="button" onClick={() => setPapersSection('practice')}><Files size={16} /><span>Practice papers</span></button>
                <button className={`nav-row ${papersSection === 'database' ? 'nav-row--active' : ''}`} type="button" onClick={() => setPapersSection('database')}><Database size={16} /><span>Question database</span></button>
                <button className={`nav-row ${papersSection === 'worksheets' ? 'nav-row--active' : ''}`} type="button" onClick={() => setPapersSection('worksheets')}><FolderKanban size={16} /><span>Worksheets</span></button>
              </nav>
              <div className="sidebar-scroll papers-sidebar-copy">
                <section className="sidebar-section">
                  <div className="section-heading"><span>Archive</span></div>
                  <p>{papersSection === 'worksheets' ? 'PDFs exported from Studio are stored locally and can be categorized here.' : 'Question papers from CamCrribs are stored locally. Solutions are excluded.'}</p>
                </section>
              </div>
            </>
          )}

          <div className="sidebar-footer">
            {mode === 'agent' ? (
              <button className="profile-row" type="button">
                <span className="avatar">Y</span><span className="profile-copy"><strong>Personal</strong><small>Local workspace</small></span><Settings size={15} />
              </button>
            ) : mode === 'studio' ? (
              <button className="profile-row engine-profile" type="button" disabled={!latex.project} onClick={() => void latex.revealProject()}>
                <span className={`engine-dot ${latex.project?.engine.latexmk ? 'engine-dot--ready' : ''}`} />
                <span className="profile-copy"><strong>Local typesetter</strong><small>{latex.project?.engine.label ?? 'Detecting TeX…'}</small></span><Settings size={15} />
              </button>
            ) : (
              <button className="profile-row engine-profile" type="button" onClick={() => void (papersSection === 'worksheets' ? window.workbench.papers.revealWorksheets() : window.workbench.papers.revealArchive())}>
                <span className="engine-dot engine-dot--ready" />
                <span className="profile-copy"><strong>{papersSection === 'worksheets' ? 'Worksheets' : 'Part IA archive'}</strong><small>{papersSection === 'worksheets' ? 'Studio exports · Local' : '162 PDFs · Local'}</small></span><Settings size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="sidebar-resize-handle" onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => {
          resizeState.current = { startX: event.clientX, startWidth: sidebarWidth };
          document.body.classList.add('is-resizing');
        }} />
      </aside>

      <main className="main-surface">
        {mode === 'agent' ? (
          <>
            <header className="main-titlebar drag-region">
              {!sidebarOpen && sidebarToggle}
              <div className="titlebar-left no-drag">
                <span className="page-title">{activeThread ? threads.find((thread) => thread.id === activeThread)?.title : 'New thread'}</span>
              </div>
              <div className="titlebar-actions no-drag">
                <button className="toolbar-button" type="button" onClick={cycleTheme}><SlidersHorizontal size={15} /><span>{theme}</span></button>
                <IconButton label="Thread options"><MoreHorizontal size={17} /></IconButton>
              </div>
            </header>
            <section className="home-view">
              <div className="home-content">
                <div className="hero-mark" aria-hidden="true"><Bot size={22} /></div>
                <h1>What do you want to work on?</h1>
                <form className="composer" onSubmit={submit}>
                  <textarea ref={textareaRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
                    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); }
                  }} placeholder="Ask anything, @ to add files, / for commands" rows={3} autoFocus aria-label="Message" />
                  <div className="composer-toolbar">
                    <div className="composer-tools"><IconButton label="Add files"><Plus size={18} /></IconButton><button className="composer-select" type="button"><span>Local</span><ChevronDown size={13} /></button></div>
                    <div className="composer-tools composer-tools--right"><button className="composer-select model-select" type="button"><span>GPT-5.6</span><ChevronDown size={13} /></button><button className="send-button" type="submit" disabled={!draft.trim()}><ArrowUp size={17} /></button></div>
                  </div>
                </form>
                <div className="quick-actions">
                  <button type="button"><MessageSquareText size={15} /><span>Plan a feature</span></button>
                  <button type="button"><FileText size={15} /><span>Review files</span></button>
                  <button type="button"><GitBranch size={15} /><span>Work in a branch</span></button>
                </div>
              </div>
            </section>
          </>
        ) : mode === 'studio' ? (
          <>
            {studioView === 'projects' || !latex.project ? (
              <LatexProjectLibrary
                sidebarToggle={!sidebarOpen ? sidebarToggle : undefined}
                onNewProject={openNewProject}
                onOpenFolder={() => void openProjectFolder()}
                onOpenEditor={() => setStudioView('editor')}
              />
            ) : <LatexStudio theme={theme} sidebarToggle={!sidebarOpen ? sidebarToggle : undefined} />}
          </>
        ) : (
          <>
            {papersSection === 'syllabus'
              ? <PartIaSyllabus sidebarToggle={!sidebarOpen ? sidebarToggle : undefined} />
              : papersSection === 'worksheets'
                ? <WorksheetsWorkspace sidebarToggle={!sidebarOpen ? sidebarToggle : undefined} onEditSource={editWorksheetSource} />
                : <PapersWorkspace key={papersSection} sidebarToggle={!sidebarOpen ? sidebarToggle : undefined} section={papersSection} onOpenStudio={() => { setMode('studio'); setStudioView('editor'); }} />}
          </>
        )}

        <footer className="status-bar">
          {mode === 'agent' ? <button type="button"><GitBranch size={13} /><span>main</span></button> : mode === 'studio' ? <button type="button" disabled={!latex.project} onClick={() => void latex.revealProject()}><FolderOpen size={13} /><span>{latex.project?.root ?? 'No project selected'}</span></button> : papersSection === 'worksheets' ? <button type="button" onClick={() => void window.workbench.papers.revealWorksheets()}><FolderOpen size={13} /><span>Worksheets</span></button> : <button type="button" onClick={() => void window.workbench.papers.revealArchive()}><FolderOpen size={13} /><span>Part IA archive</span></button>}
          <span className="status-spacer" />
          {mode === 'studio' && <span>{latex.compileResult?.success ? 'PDF ready' : 'Local compile'} · </span>}
          <span>Workbench {window.workbench?.version ?? '0.2.0'}</span>
        </footer>
      </main>

      {newProjectOpen && (
        <div className="dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !creatingProject) setNewProjectOpen(false);
        }}>
          <form className="new-project-dialog" onSubmit={(event) => void submitNewProject(event)}>
            <div className="new-project-dialog-header">
              <span className="new-project-dialog-mark"><TexMark /></span>
              <button type="button" aria-label="Close" onClick={() => setNewProjectOpen(false)} disabled={creatingProject}><X size={15} /></button>
            </div>
            <h2>New LaTeX project</h2>
            <p>Creates a local project with a main file, sections, figures, and bibliography.</p>
            <label>
              <span>Project name</span>
              <input autoFocus value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} placeholder="Untitled project" maxLength={80} />
            </label>
            {newProjectError && <div className="new-project-error">{newProjectError}</div>}
            <div className="new-project-dialog-actions">
              <button type="button" className="secondary-action" onClick={() => setNewProjectOpen(false)} disabled={creatingProject}>Cancel</button>
              <button type="submit" className="primary-action" disabled={!newProjectName.trim() || creatingProject}>{creatingProject ? 'Creating…' : 'Create project'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function App() {
  return <LatexWorkspaceProvider><WorkbenchApp /></LatexWorkspaceProvider>;
}

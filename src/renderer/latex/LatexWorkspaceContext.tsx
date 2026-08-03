import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  ForwardSyncResult,
  InverseSyncResult,
  LatexCompileResult,
  LatexProject,
  LatexProjectSummary,
} from '../../shared/latex-types';

type SaveState = 'saved' | 'saving' | 'dirty';

function titleFromLatex(contents: string, fallback: string) {
  const encoded = contents.match(/\\title\s*\{([^{}]*)\}/)?.[1]?.trim();
  return encoded?.replace(/\\([#$%&_])/g, '$1') || fallback;
}

function sourceWithTitle(contents: string, title: string) {
  const safeTitle = title.replace(/[{}\\]/g, '').replace(/([#$%&_])/g, '\\$1').trim();
  const pattern = /(\\title\s*\{)[^{}]*(\})/;
  if (pattern.test(contents)) return contents.replace(pattern, `$1${safeTitle}$2`);
  if (contents.includes('\\begin{document}')) return contents.replace('\\begin{document}', `\\title{${safeTitle}}\n\n\\begin{document}`);
  throw new Error('The main document needs a \\begin{document} line before its title can be changed.');
}

type LatexWorkspaceValue = {
  project: LatexProject | null;
  projects: LatexProjectSummary[];
  activeFile: string;
  source: string;
  documentTitle: string;
  saveState: SaveState;
  compileState: 'idle' | 'compiling';
  compileResult: LatexCompileResult | null;
  pdfData: Uint8Array | null;
  error: string | null;
  setSource: (source: string) => void;
  setDocumentTitle: (title: string) => Promise<void>;
  openFile: (relativePath: string) => Promise<void>;
  save: () => Promise<void>;
  compile: () => Promise<LatexCompileResult | null>;
  openProject: () => Promise<boolean>;
  createProject: (name: string) => Promise<void>;
  updateProjectInfo: (root: string, name: string, documentTitle: string) => Promise<void>;
  deleteProject: (root: string) => Promise<void>;
  switchProject: (root: string) => Promise<void>;
  refreshProject: (activePath?: string) => Promise<void>;
  refreshProjects: () => Promise<void>;
  createEntry: (kind: 'file' | 'directory', parentPath?: string, name?: string) => Promise<void>;
  renameEntry: (relativePath: string, name: string) => Promise<void>;
  deleteEntry: (relativePath: string) => Promise<void>;
  uploadEntries: (parentPath?: string) => Promise<void>;
  revealProject: () => Promise<void>;
  forwardSync: (line: number, column: number) => Promise<ForwardSyncResult | null>;
  inverseSync: (page: number, x: number, y: number) => Promise<InverseSyncResult | null>;
};

const LatexWorkspaceContext = createContext<LatexWorkspaceValue | null>(null);

export function LatexWorkspaceProvider({ children }: { children: ReactNode }) {
  const [project, setProject] = useState<LatexProject | null>(null);
  const [projects, setProjects] = useState<LatexProjectSummary[]>([]);
  const [activeFile, setActiveFile] = useState('');
  const [source, setSourceState] = useState('');
  const [documentTitle, setDocumentTitleState] = useState('Document');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [compileState, setCompileState] = useState<'idle' | 'compiling'>('idle');
  const [compileResult, setCompileResult] = useState<LatexCompileResult | null>(null);
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sourceRef = useRef('');
  const activeFileRef = useRef('');

  const refreshProjects = useCallback(async () => {
    setProjects(await window.workbench.latex.listProjects());
  }, []);

  const clearProject = useCallback(() => {
    setProject(null);
    setActiveFile('');
    activeFileRef.current = '';
    setSourceState('');
    sourceRef.current = '';
    setDocumentTitleState('Document');
    setSaveState('saved');
    setCompileState('idle');
    setCompileResult(null);
    setPdfData(null);
    setError(null);
  }, []);

  const loadProject = useCallback(async (snapshot: LatexProject, shouldCompile = true) => {
    setProject(snapshot);
    setCompileResult(null);
    setPdfData(null);
    setActiveFile(snapshot.entryFile);
    activeFileRef.current = snapshot.entryFile;
    const contents = await window.workbench.latex.readFile(snapshot.entryFile);
    setSourceState(contents);
    sourceRef.current = contents;
    setDocumentTitleState(titleFromLatex(contents, snapshot.name));
    setSaveState('saved');
    setError(null);

    if (shouldCompile) {
      setCompileState('compiling');
      const result = await window.workbench.latex.compile(snapshot.entryFile);
      setCompileResult(result);
      setPdfData(result.pdfData ? new Uint8Array(result.pdfData) : null);
      setCompileState('idle');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void window.workbench.latex
      .initialize()
      .then(async (snapshot) => {
        if (!cancelled) {
          if (snapshot) await loadProject(snapshot);
          else clearProject();
          await refreshProjects();
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [clearProject, loadProject, refreshProjects]);

  const save = useCallback(async () => {
    const file = activeFileRef.current;
    if (!file) return;
    setSaveState('saving');
    await window.workbench.latex.writeFile(file, sourceRef.current);
    setSaveState('saved');
  }, []);

  useEffect(() => {
    if (saveState !== 'dirty') return;
    const timer = window.setTimeout(() => {
      void save().catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
        setSaveState('dirty');
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [save, saveState, source]);

  const setSource = useCallback((nextSource: string) => {
    sourceRef.current = nextSource;
    setSourceState(nextSource);
    setSaveState('dirty');
    if (activeFileRef.current === project?.entryFile) {
      setDocumentTitleState(titleFromLatex(nextSource, project.name));
    }
  }, [project?.entryFile, project?.name]);

  const setDocumentTitle = useCallback(async (nextTitle: string) => {
    if (!project) return;
    const normalized = nextTitle.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!normalized) throw new Error('Enter a document title.');
    try {
      if (activeFileRef.current !== project.entryFile && saveState !== 'saved') await save();
      const entrySource = activeFileRef.current === project.entryFile
        ? sourceRef.current
        : await window.workbench.latex.readFile(project.entryFile);
      const updated = sourceWithTitle(entrySource, normalized);
      await window.workbench.latex.writeFile(project.entryFile, updated);
      if (activeFileRef.current === project.entryFile) {
        sourceRef.current = updated;
        setSourceState(updated);
        setSaveState('saved');
      }
      setDocumentTitleState(normalized);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      throw reason;
    }
  }, [project, save, saveState]);

  const openFile = useCallback(
    async (relativePath: string) => {
      if (relativePath === activeFileRef.current) return;
      if (saveState !== 'saved') await save();
      const contents = await window.workbench.latex.readFile(relativePath);
      activeFileRef.current = relativePath;
      sourceRef.current = contents;
      setActiveFile(relativePath);
      setSourceState(contents);
      setSaveState('saved');
      setError(null);
    },
    [save, saveState],
  );

  const compile = useCallback(async () => {
    if (!project) return null;
    try {
      await save();
      setCompileState('compiling');
      setError(null);
      const result = await window.workbench.latex.compile(project.entryFile);
      setCompileResult(result);
      if (result.pdfData) setPdfData(new Uint8Array(result.pdfData));
      await refreshProjects();
      return result;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return null;
    } finally {
      setCompileState('idle');
    }
  }, [project, refreshProjects, save]);

  const openProject = useCallback(async () => {
    if (saveState !== 'saved') await save();
    const snapshot = await window.workbench.latex.openProject();
    if (snapshot) {
      await loadProject(snapshot);
      await refreshProjects();
      return true;
    }
    return false;
  }, [loadProject, refreshProjects, save, saveState]);

  const createProject = useCallback(
    async (name: string) => {
      if (saveState !== 'saved') await save();
      try {
        const snapshot = await window.workbench.latex.createProject(name);
        await loadProject(snapshot);
        await refreshProjects();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
        throw reason;
      }
    },
    [loadProject, refreshProjects, save, saveState],
  );

  const updateProjectInfo = useCallback(async (root: string, name: string, nextDocumentTitle: string) => {
    const editingActiveProject = root === project?.root;
    if (editingActiveProject && saveState !== 'saved') await save();
    try {
      await window.workbench.latex.updateProjectInfo(root, { name, documentTitle: nextDocumentTitle });
      if (editingActiveProject) {
        await loadProject(await window.workbench.latex.refreshProject());
      }
      await refreshProjects();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      throw reason;
    }
  }, [loadProject, project?.root, refreshProjects, save, saveState]);

  const deleteProject = useCallback(async (root: string) => {
    const deletingActiveProject = root === project?.root;
    if (deletingActiveProject && saveState !== 'saved') await save();
    try {
      const nextProject = await window.workbench.latex.deleteProject(root);
      if (deletingActiveProject) {
        if (nextProject) await loadProject(nextProject);
        else clearProject();
      }
      await refreshProjects();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      throw reason;
    }
  }, [clearProject, loadProject, project?.root, refreshProjects, save, saveState]);

  const switchProject = useCallback(
    async (root: string) => {
      if (root === project?.root) return;
      if (saveState !== 'saved') await save();
      try {
        const snapshot = await window.workbench.latex.switchProject(root);
        await loadProject(snapshot);
        await refreshProjects();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
        throw reason;
      }
    },
    [loadProject, project?.root, refreshProjects, save, saveState],
  );

  const createEntry = useCallback(
    async (kind: 'file' | 'directory', parentPath?: string, name?: string) => {
      const snapshot = await window.workbench.latex.createEntry(kind, parentPath, name);
      setProject(snapshot);
      await refreshProjects();
    },
    [refreshProjects],
  );

  const renameEntry = useCallback(async (relativePath: string, name: string) => {
    if (saveState !== 'saved') await save();
    const snapshot = await window.workbench.latex.renameEntry(relativePath, name);
    setProject(snapshot);
    await refreshProjects();
    const parent = relativePath.includes('/') ? relativePath.slice(0, relativePath.lastIndexOf('/') + 1) : '';
    const renamedPath = `${parent}${name.trim()}`;
    const nextActivePath = activeFileRef.current === relativePath
      ? renamedPath
      : activeFileRef.current.startsWith(`${relativePath}/`)
        ? `${renamedPath}${activeFileRef.current.slice(relativePath.length)}`
        : null;
    if (nextActivePath) {
      const contents = await window.workbench.latex.readFile(nextActivePath);
      activeFileRef.current = nextActivePath;
      sourceRef.current = contents;
      setActiveFile(nextActivePath);
      setSourceState(contents);
      setSaveState('saved');
    }
  }, [refreshProjects, save, saveState]);

  const deleteEntry = useCallback(async (relativePath: string) => {
    const deletingActive = activeFileRef.current === relativePath || activeFileRef.current.startsWith(`${relativePath}/`);
    if (!deletingActive && saveState !== 'saved') await save();
    const snapshot = await window.workbench.latex.deleteEntry(relativePath);
    setProject(snapshot);
    await refreshProjects();
    if (deletingActive) {
      const contents = await window.workbench.latex.readFile(snapshot.entryFile);
      activeFileRef.current = snapshot.entryFile;
      sourceRef.current = contents;
      setActiveFile(snapshot.entryFile);
      setSourceState(contents);
      setSaveState('saved');
    }
  }, [refreshProjects, save, saveState]);

  const uploadEntries = useCallback(async (parentPath?: string) => {
    const snapshot = await window.workbench.latex.uploadEntries(parentPath);
    if (!snapshot) return;
    setProject(snapshot);
    await refreshProjects();
  }, [refreshProjects]);

  const refreshProject = useCallback(
    async (activePath?: string) => {
      const snapshot = await window.workbench.latex.refreshProject();
      setProject(snapshot);
      await refreshProjects();
      if (activePath) {
        const contents = await window.workbench.latex.readFile(activePath);
        activeFileRef.current = activePath;
        sourceRef.current = contents;
        setActiveFile(activePath);
        setSourceState(contents);
        setSaveState('saved');
      }
    },
    [refreshProjects],
  );

  const revealProject = useCallback(() => window.workbench.latex.revealProject(), []);

  const forwardSync = useCallback(
    async (line: number, column: number) => {
      if (!project || !activeFile) return null;
      await save();
      return window.workbench.latex.forwardSync(activeFile, line, column, project.entryFile);
    },
    [activeFile, project, save],
  );

  const inverseSync = useCallback(
    async (page: number, x: number, y: number) => {
      if (!project) return null;
      return window.workbench.latex.inverseSync(page, x, y, project.entryFile);
    },
    [project],
  );

  const value = useMemo<LatexWorkspaceValue>(
    () => ({
      project,
      projects,
      activeFile,
      source,
      documentTitle,
      saveState,
      compileState,
      compileResult,
      pdfData,
      error,
      setSource,
      setDocumentTitle,
      openFile,
      save,
      compile,
      openProject,
      createProject,
      updateProjectInfo,
      deleteProject,
      switchProject,
      refreshProject,
      refreshProjects,
      createEntry,
      renameEntry,
      deleteEntry,
      uploadEntries,
      revealProject,
      forwardSync,
      inverseSync,
    }),
    [
      activeFile,
      compile,
      compileResult,
      compileState,
      createProject,
      deleteProject,
      createEntry,
      deleteEntry,
      documentTitle,
      error,
      forwardSync,
      inverseSync,
      openFile,
      openProject,
      pdfData,
      project,
      projects,
      refreshProject,
      refreshProjects,
      renameEntry,
      revealProject,
      save,
      saveState,
      setSource,
      setDocumentTitle,
      source,
      switchProject,
      updateProjectInfo,
      uploadEntries,
    ],
  );

  return <LatexWorkspaceContext.Provider value={value}>{children}</LatexWorkspaceContext.Provider>;
}

export function useLatexWorkspace() {
  const value = useContext(LatexWorkspaceContext);
  if (!value) throw new Error('useLatexWorkspace must be used inside LatexWorkspaceProvider.');
  return value;
}

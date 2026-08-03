import { app, dialog, shell } from 'electron';
import { execFile } from 'node:child_process';
import { constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  ForwardSyncResult,
  InverseSyncResult,
  LatexCompileResult,
  LatexDiagnostic,
  LatexFileNode,
  LatexProject,
  LatexProjectInfoUpdate,
  LatexProjectSummary,
} from '../shared/latex-types';

const execFileAsync = promisify(execFile);
const editableExtensions = new Set(['.tex', '.bib', '.sty', '.cls', '.md', '.txt']);
const supportedExtensions = new Set([...editableExtensions, '.png', '.jpg', '.jpeg', '.gif', '.svg', '.pdf', '.eps']);
const executableSearchPaths = ['/opt/homebrew/bin', '/Library/TeX/texbin', '/usr/local/bin', '/usr/bin', '/bin'];
const processEnv = {
  ...process.env,
  PATH: [...executableSearchPaths, process.env.PATH ?? ''].join(':'),
};

const starterMain = String.raw`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{microtype}
\usepackage[hidelinks]{hyperref}

\title{Welcome to Workbench Studio}
\author{Your local writing workspace}
\date{\today}

\begin{document}
\maketitle

\input{sections/introduction}

\section{A first calculation}
For a lightly damped oscillator, the displacement satisfies
\begin{equation}
  m\ddot{x} + c\dot{x} + kx = F_0\cos(\omega t).
\end{equation}
The editor, compiler, and preview are all running locally on your Mac.

\section{Next steps}
Double-click a line in the source to locate it in the PDF. Double-click the PDF to return to the corresponding source line.

\end{document}
`;

const starterIntroduction = String.raw`\section{A calm place to think}
Workbench Studio combines a structured LaTeX project with a fast local preview. Files remain on your machine and compile with your TeX Live installation.

Use the project tree to split a large document into chapters, sections, bibliographies, figures, and local style packages.
`;

const starterBibliography = String.raw`@book{lamport1994latex,
  author    = {Leslie Lamport},
  title     = {LaTeX: A Document Preparation System},
  year      = {1994},
  publisher = {Addison-Wesley}
}
`;

let activeProjectRoot: string | null = null;

type ProjectRegistry = {
  activeRoot: string | null;
  projects: Array<{ root: string; lastOpenedAt: number }>;
};

const emptyProjectRegistry = (): ProjectRegistry => ({ activeRoot: null, projects: [] });

function projectRegistryPath() {
  return path.join(app.getPath('userData'), 'latex-projects.json');
}

async function readProjectRegistry(): Promise<ProjectRegistry> {
  try {
    const parsed = JSON.parse(await fs.readFile(projectRegistryPath(), 'utf8')) as Partial<ProjectRegistry>;
    const projects = Array.isArray(parsed.projects)
      ? parsed.projects
          .filter((entry): entry is { root: string; lastOpenedAt: number } =>
            typeof entry?.root === 'string' && typeof entry?.lastOpenedAt === 'number',
          )
          .map((entry) => ({ root: path.resolve(entry.root), lastOpenedAt: entry.lastOpenedAt }))
      : [];
    return {
      activeRoot: typeof parsed.activeRoot === 'string' ? path.resolve(parsed.activeRoot) : null,
      projects,
    };
  } catch {
    return emptyProjectRegistry();
  }
}

async function writeProjectRegistry(registry: ProjectRegistry) {
  await fs.mkdir(path.dirname(projectRegistryPath()), { recursive: true });
  await fs.writeFile(projectRegistryPath(), JSON.stringify(registry, null, 2), 'utf8');
}

async function isDirectory(directory: string) {
  try {
    return (await fs.stat(directory)).isDirectory();
  } catch {
    return false;
  }
}

function defaultProjectsRoot() {
  return path.join(app.getPath('documents'), 'Workbench', 'Projects');
}

async function discoverDefaultProjects() {
  const root = defaultProjectsRoot();
  await fs.mkdir(root, { recursive: true });
  const entries = await fs.readdir(root, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => path.join(root, entry.name));
}

async function rememberProject(root: string) {
  const resolvedRoot = path.resolve(root);
  const registry = await readProjectRegistry();
  const now = Date.now();
  registry.activeRoot = resolvedRoot;
  registry.projects = [
    { root: resolvedRoot, lastOpenedAt: now },
    ...registry.projects.filter((entry) => entry.root !== resolvedRoot),
  ].slice(0, 24);
  await writeProjectRegistry(registry);
}

function escapeLatex(value: string) {
  return value.replace(/([#$%&_{}])/g, '\\$1').replace(/~/g, '\\textasciitilde{}').replace(/\^/g, '\\textasciicircum{}');
}

function latexTitleFromSource(contents: string, fallback: string) {
  const encoded = contents.match(/\\title\s*\{([^{}]*)\}/)?.[1]?.trim();
  return encoded?.replace(/\\([#$%&_{}])/g, '$1') || fallback;
}

function sourceWithProjectTitle(contents: string, title: string) {
  const encoded = escapeLatex(title);
  const pattern = /(\\title\s*\{)[^{}]*(\})/;
  if (pattern.test(contents)) return contents.replace(pattern, `$1${encoded}$2`);
  if (contents.includes('\\begin{document}')) return contents.replace('\\begin{document}', `\\title{${encoded}}\n\n\\begin{document}`);
  throw new Error('The main document needs a \\begin{document} line before its title can be changed.');
}

function validateProjectName(name: string) {
  const value = name.replace(/\s+/g, ' ').trim();
  if (!value || value.length > 80 || value === '.' || value === '..' || value.startsWith('.') || /[/\\:\0]/.test(value)) {
    throw new Error('Choose a project name without slashes, colons, or a leading dot.');
  }
  return value;
}

async function createProjectTemplate(root: string, projectName: string) {
  const title = escapeLatex(projectName);
  const main = String.raw`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{microtype}
\usepackage[hidelinks]{hyperref}

\title{${title}}
\author{Yejun Lee @ St. Johns College, Cambridge}
\date{\today}

\begin{document}
\maketitle

\end{document}
`;

  await fs.mkdir(path.join(root, 'figures'), { recursive: true });
  await fs.writeFile(path.join(root, 'main.tex'), main, 'utf8');
  await fs.writeFile(path.join(root, 'references.bib'), '% Add bibliography entries here.\n', 'utf8');
}

async function canExecute(candidate: string) {
  try {
    await fs.access(candidate, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findExecutable(name: string) {
  for (const directory of executableSearchPaths) {
    const candidate = path.join(directory, name);
    if (await canExecute(candidate)) return candidate;
  }
  return null;
}

function requireProjectRoot() {
  if (!activeProjectRoot) throw new Error('No LaTeX project is open.');
  return activeProjectRoot;
}

export function getActiveLatexProjectRoot() {
  return requireProjectRoot();
}

function resolveProjectPath(relativePath: string) {
  const root = requireProjectRoot();
  const resolved = path.resolve(root, relativePath);
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('The requested path is outside the open project.');
  }
  return resolved;
}

function normalizeRelativePath(absolutePath: string) {
  return path.relative(requireProjectRoot(), absolutePath).split(path.sep).join('/');
}

async function ensureStarterProject() {
  const root = path.join(app.getPath('documents'), 'Workbench', 'Projects', 'Welcome');
  await fs.mkdir(path.join(root, 'sections'), { recursive: true });

  const files: Array<[string, string]> = [
    ['main.tex', starterMain],
    [path.join('sections', 'introduction.tex'), starterIntroduction],
    ['references.bib', starterBibliography],
  ];

  for (const [relativePath, contents] of files) {
    const destination = path.join(root, relativePath);
    try {
      await fs.access(destination);
    } catch {
      await fs.writeFile(destination, contents, 'utf8');
    }
  }

  return root;
}

async function listFiles(directory: string, root = directory): Promise<LatexFileNode[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const nodes: LatexFileNode[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const absolutePath = path.join(directory, entry.name);
    const relativePath = path.relative(root, absolutePath).split(path.sep).join('/');

    if (entry.isDirectory()) {
      nodes.push({
        name: entry.name,
        path: relativePath,
        type: 'directory',
        children: await listFiles(absolutePath, root),
      });
      continue;
    }

    if (supportedExtensions.has(path.extname(entry.name).toLowerCase())) {
      nodes.push({ name: entry.name, path: relativePath, type: 'file', editable: editableExtensions.has(path.extname(entry.name).toLowerCase()) });
    }
  }

  return nodes.sort((left, right) => {
    if (left.type !== right.type) return left.type === 'directory' ? -1 : 1;
    if (left.name === 'main.tex') return -1;
    if (right.name === 'main.tex') return 1;
    return left.name.localeCompare(right.name);
  });
}

async function createSnapshot(): Promise<LatexProject> {
  const root = requireProjectRoot();
  const latexmk = await findExecutable('latexmk');
  const synctex = await findExecutable('synctex');
  const files = await listFiles(root);
  const allFiles = flattenFiles(files);
  const entryFile = allFiles.find((file) => file.path === 'main.tex')?.path ?? allFiles[0]?.path ?? 'main.tex';

  return {
    name: path.basename(root),
    root,
    entryFile,
    files,
    engine: {
      latexmk,
      synctex,
      label: latexmk ? 'TeX Live 2026 · Local' : 'TeX engine unavailable',
    },
  };
}

function flattenFiles(nodes: LatexFileNode[]): LatexFileNode[] {
  return nodes.flatMap((node) => (node.type === 'directory' ? flattenFiles(node.children ?? []) : [node]));
}

async function createProjectSummary(root: string, lastOpenedAt: number): Promise<LatexProjectSummary | null> {
  try {
    const files = await listFiles(root);
    const flatFiles = flattenFiles(files);
    const entryFile = flatFiles.find((file) => file.path === 'main.tex')?.path ?? flatFiles[0]?.path ?? 'main.tex';
    const fallbackName = path.basename(root);
    const entrySource = await fs.readFile(path.join(root, entryFile), 'utf8').catch(() => '');
    const pdfPath = path.join(root, '.workbench-build', `${path.basename(entryFile, path.extname(entryFile))}.pdf`);
    let pdfUpdatedAt: number | undefined;
    try {
      pdfUpdatedAt = (await fs.stat(pdfPath)).mtimeMs;
    } catch {
      pdfUpdatedAt = undefined;
    }
    return {
      name: fallbackName,
      documentTitle: latexTitleFromSource(entrySource, fallbackName),
      root,
      entryFile,
      fileCount: flatFiles.length,
      lastOpenedAt,
      pdfAvailable: pdfUpdatedAt !== undefined,
      pdfUpdatedAt,
    };
  } catch {
    return null;
  }
}

export async function listLatexProjects() {
  const registry = await readProjectRegistry();
  const discoveredRoots = await discoverDefaultProjects();
  const roots = new Map(registry.projects.map((entry) => [entry.root, entry.lastOpenedAt]));

  for (const root of discoveredRoots) {
    if (!roots.has(root)) {
      const stats = await fs.stat(root);
      roots.set(root, stats.mtimeMs);
    }
  }

  const summaries = await Promise.all(
    [...roots].map(([root, lastOpenedAt]) => createProjectSummary(root, lastOpenedAt)),
  );
  return summaries
    .filter((summary): summary is LatexProjectSummary => Boolean(summary))
    .sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
}

export async function readLatexProjectPdf(root: string, entryFile: string) {
  const resolvedRoot = path.resolve(root);
  const registry = await readProjectRegistry();
  const discoveredRoots = await discoverDefaultProjects();
  const allowedRoots = new Set([
    ...registry.projects.map((entry) => path.resolve(entry.root)),
    ...discoveredRoots.map((candidate) => path.resolve(candidate)),
  ]);
  if (!allowedRoots.has(resolvedRoot)) throw new Error('This project is not registered with Workbench.');

  const resolvedEntry = path.resolve(resolvedRoot, entryFile);
  const relativeEntry = path.relative(resolvedRoot, resolvedEntry);
  if (relativeEntry.startsWith('..') || path.isAbsolute(relativeEntry)) {
    throw new Error('The requested entry file is outside the project.');
  }
  const pdfPath = path.join(resolvedRoot, '.workbench-build', `${path.basename(resolvedEntry, path.extname(resolvedEntry))}.pdf`);
  return new Uint8Array(await fs.readFile(pdfPath));
}

function parseDiagnostics(log: string): LatexDiagnostic[] {
  const diagnostics: LatexDiagnostic[] = [];
  const seen = new Set<string>();

  for (const line of log.split('\n')) {
    const fileLine = line.match(/^(.+?\.tex):(\d+):\s*(.+)$/);
    const latexError = line.match(/^!\s*(?:LaTeX Error:\s*)?(.+)$/);
    const warning = line.match(/(?:LaTeX|Package .*?) Warning:\s*(.+)$/);

    let diagnostic: LatexDiagnostic | null = null;
    if (fileLine) {
      diagnostic = {
        file: path.basename(fileLine[1]),
        line: Number(fileLine[2]),
        message: fileLine[3].trim(),
        severity: 'error',
      };
    } else if (latexError) {
      diagnostic = { message: latexError[1].trim(), severity: 'error' };
    } else if (warning) {
      diagnostic = { message: warning[1].trim(), severity: 'warning' };
    }

    if (!diagnostic) continue;
    const key = `${diagnostic.file}:${diagnostic.line}:${diagnostic.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      diagnostics.push(diagnostic);
    }
  }

  return diagnostics.slice(0, 50);
}

function parseSyncOutput(output: string) {
  const values = new Map<string, string>();
  for (const line of output.split('\n')) {
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    values.set(line.slice(0, separator).trim().toLowerCase(), line.slice(separator + 1).trim());
  }
  return values;
}

export async function initializeLatexProject() {
  if (!activeProjectRoot) {
    const starterRoot = await ensureStarterProject();
    const registry = await readProjectRegistry();
    activeProjectRoot = registry.activeRoot && (await isDirectory(registry.activeRoot))
      ? registry.activeRoot
      : starterRoot;
    await rememberProject(activeProjectRoot);
  }
  return createSnapshot();
}

export async function openLatexProject() {
  const result = await dialog.showOpenDialog({
    title: 'Open a LaTeX project',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  activeProjectRoot = path.resolve(result.filePaths[0]);
  await rememberProject(activeProjectRoot);
  return createSnapshot();
}

export async function createLatexProject(name: string) {
  const projectName = validateProjectName(name);

  const projectsRoot = defaultProjectsRoot();
  await fs.mkdir(projectsRoot, { recursive: true });
  const destination = path.join(projectsRoot, projectName);
  if (await isDirectory(destination)) throw new Error('A project with this name already exists.');

  await fs.mkdir(destination);
  try {
    await createProjectTemplate(destination, projectName);
  } catch (error) {
    throw new Error(`The project folder was created, but its template could not be written: ${String(error)}`);
  }

  activeProjectRoot = destination;
  await rememberProject(destination);
  return createSnapshot();
}

async function requireKnownProject(root: string) {
  const resolvedRoot = path.resolve(root);
  const registry = await readProjectRegistry();
  const discoveredRoots = await discoverDefaultProjects();
  const known = registry.projects.some((entry) => entry.root === resolvedRoot) || discoveredRoots.includes(resolvedRoot);
  if (!known || !(await isDirectory(resolvedRoot))) throw new Error('This project is no longer available.');
  if (resolvedRoot === path.parse(resolvedRoot).root || resolvedRoot === path.resolve(defaultProjectsRoot())) {
    throw new Error('Workbench cannot modify this folder as a project.');
  }
  return { resolvedRoot, registry, discoveredRoots };
}

export async function updateLatexProjectInfo(root: string, update: LatexProjectInfoUpdate) {
  const { resolvedRoot, registry } = await requireKnownProject(root);
  const name = validateProjectName(update.name);
  const documentTitle = update.documentTitle.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!documentTitle) throw new Error('Enter a document title.');

  const existingSummary = await createProjectSummary(resolvedRoot, Date.now());
  if (!existingSummary) throw new Error('This project could not be read.');
  const updatedSource = sourceWithProjectTitle(
    await fs.readFile(path.join(resolvedRoot, existingSummary.entryFile), 'utf8'),
    documentTitle,
  );
  const destination = path.join(path.dirname(resolvedRoot), name);
  if (destination !== resolvedRoot && await isDirectory(destination)) throw new Error('A project with this name already exists.');

  if (destination !== resolvedRoot) await fs.rename(resolvedRoot, destination);
  await fs.writeFile(path.join(destination, existingSummary.entryFile), updatedSource, 'utf8');

  registry.activeRoot = registry.activeRoot === resolvedRoot ? destination : registry.activeRoot;
  registry.projects = registry.projects.map((entry) => entry.root === resolvedRoot ? { ...entry, root: destination } : entry);
  await writeProjectRegistry(registry);
  if (activeProjectRoot === resolvedRoot) activeProjectRoot = destination;

  const summary = await createProjectSummary(destination, registry.projects.find((entry) => entry.root === destination)?.lastOpenedAt ?? Date.now());
  if (!summary) throw new Error('The updated project could not be read.');
  return summary;
}

export async function deleteLatexProject(root: string) {
  const { resolvedRoot, registry, discoveredRoots } = await requireKnownProject(root);
  await shell.trashItem(resolvedRoot);
  registry.projects = registry.projects.filter((entry) => entry.root !== resolvedRoot);

  if (registry.activeRoot === resolvedRoot || activeProjectRoot === resolvedRoot) {
    const candidates = [...registry.projects.map((entry) => entry.root), ...discoveredRoots]
      .filter((candidate, index, values) => candidate !== resolvedRoot && values.indexOf(candidate) === index);
    let nextRoot: string | null = null;
    for (const candidate of candidates) {
      if (await isDirectory(candidate)) { nextRoot = candidate; break; }
    }
    activeProjectRoot = nextRoot ?? await ensureStarterProject();
    registry.activeRoot = activeProjectRoot;
    registry.projects = [
      { root: activeProjectRoot, lastOpenedAt: Date.now() },
      ...registry.projects.filter((entry) => entry.root !== activeProjectRoot),
    ];
  }

  await writeProjectRegistry(registry);
  return createSnapshot();
}

export async function switchLatexProject(root: string) {
  const resolvedRoot = path.resolve(root);
  const registry = await readProjectRegistry();
  const discoveredRoots = await discoverDefaultProjects();
  const isKnown = registry.projects.some((entry) => entry.root === resolvedRoot) || discoveredRoots.includes(resolvedRoot);
  if (!isKnown || !(await isDirectory(resolvedRoot))) throw new Error('This project is no longer available.');

  activeProjectRoot = resolvedRoot;
  await rememberProject(resolvedRoot);
  return createSnapshot();
}

export async function refreshLatexProject() {
  return createSnapshot();
}

export async function readLatexFile(relativePath: string) {
  return fs.readFile(resolveProjectPath(relativePath), 'utf8');
}

export async function writeLatexFile(relativePath: string, contents: string) {
  const destination = resolveProjectPath(relativePath);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, contents, 'utf8');
  return { savedAt: Date.now() };
}

function validateEntryName(name: string) {
  const value = name.trim();
  if (!value || value === '.' || value === '..' || value.startsWith('.') || /[/\\:\0]/.test(value)) {
    throw new Error('Choose a name without slashes, colons, or a leading dot.');
  }
  return value.slice(0, 120);
}

export async function createLatexEntry(kind: 'file' | 'directory', parentPath = '', requestedName?: string) {
  const parent = resolveProjectPath(parentPath || '.');
  const existing = new Set(await fs.readdir(parent));
  if (requestedName) {
    let name = validateEntryName(requestedName);
    if (kind === 'file' && !path.extname(name)) name = `${name}.tex`;
    if (existing.has(name)) throw new Error('A file or folder with this name already exists.');
    const destination = path.join(parent, name);
    if (kind === 'directory') await fs.mkdir(destination);
    else await fs.writeFile(destination, '% Start writing here.\n', 'utf8');
    return createSnapshot();
  }
  const baseName = kind === 'directory' ? 'new-section' : 'untitled';
  let suffix = 0;
  let name = kind === 'directory' ? baseName : `${baseName}.tex`;
  while (existing.has(name)) {
    suffix += 1;
    name = kind === 'directory' ? `${baseName}-${suffix}` : `${baseName}-${suffix}.tex`;
  }

  const destination = path.join(parent, name);
  if (kind === 'directory') {
    await fs.mkdir(destination);
  } else {
    await fs.writeFile(destination, '% Start writing here.\n', 'utf8');
  }
  return createSnapshot();
}

export async function renameLatexEntry(relativePath: string, requestedName: string) {
  const snapshot = await createSnapshot();
  if (relativePath === snapshot.entryFile) throw new Error('Rename the document from the Document title field. The main.tex entry file must keep its name.');
  const source = resolveProjectPath(relativePath);
  const destination = path.join(path.dirname(source), validateEntryName(requestedName));
  try {
    await fs.access(destination);
    throw new Error('A file or folder with this name already exists.');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await fs.rename(source, destination);
  return createSnapshot();
}

export async function deleteLatexEntry(relativePath: string) {
  const snapshot = await createSnapshot();
  if (relativePath === snapshot.entryFile || snapshot.entryFile.startsWith(`${relativePath}/`)) {
    throw new Error('The main document cannot be deleted.');
  }
  const destination = resolveProjectPath(relativePath);
  const stats = await fs.stat(destination);
  await fs.rm(destination, { recursive: stats.isDirectory() });
  return createSnapshot();
}

export async function uploadLatexEntries(parentPath = '') {
  const result = await dialog.showOpenDialog({
    title: 'Upload files to the LaTeX project',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'LaTeX project files', extensions: [...supportedExtensions].map((extension) => extension.slice(1)) },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const parent = resolveProjectPath(parentPath || '.');
  await fs.mkdir(parent, { recursive: true });
  for (const source of result.filePaths) {
    const name = validateEntryName(path.basename(source));
    const destination = path.join(parent, name);
    if (path.resolve(source) === path.resolve(destination)) continue;
    try {
      await fs.access(destination);
      throw new Error(`${name} already exists in this folder.`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    await fs.copyFile(source, destination);
  }
  return createSnapshot();
}

export async function openLatexEntry(relativePath: string) {
  const result = await shell.openPath(resolveProjectPath(relativePath));
  if (result) throw new Error(result);
}

export async function revealLatexProject() {
  await shell.openPath(requireProjectRoot());
}

function safePdfName(value: string) {
  const base = value.trim().replace(/\.pdf$/i, '').replace(/[/:\\\0]/g, '-').replace(/\s+/g, ' ').slice(0, 100);
  return `${base || 'document'}.pdf`;
}

export async function downloadLatexPdf(data: Uint8Array, suggestedName: string) {
  const downloads = app.getPath('downloads');
  const requestedName = safePdfName(suggestedName);
  const extension = path.extname(requestedName);
  const base = path.basename(requestedName, extension);
  let filePath = path.join(downloads, requestedName);
  let suffix = 2;
  while (true) {
    try {
      await fs.access(filePath);
      filePath = path.join(downloads, `${base} (${suffix})${extension}`);
      suffix += 1;
    } catch {
      break;
    }
  }
  await fs.writeFile(filePath, Buffer.from(data));
  return { filePath };
}

export async function compileLatexProject(entryFile: string): Promise<LatexCompileResult> {
  const startedAt = Date.now();
  const latexmk = await findExecutable('latexmk');
  if (!latexmk) {
    return {
      success: false,
      durationMs: 0,
      log: 'latexmk was not found. Install a TeX distribution or configure its executable path.',
      diagnostics: [{ message: 'latexmk was not found.', severity: 'error' }],
      compiledAt: Date.now(),
    };
  }

  const root = requireProjectRoot();
  const sourcePath = resolveProjectPath(entryFile);
  const buildDirectory = path.join(root, '.workbench-build');
  await fs.mkdir(buildDirectory, { recursive: true });
  let stdout = '';
  let stderr = '';
  let success = true;

  try {
    const result = await execFileAsync(
      latexmk,
      [
        '-pdf',
        '-synctex=1',
        '-interaction=nonstopmode',
        '-file-line-error',
        `-outdir=${buildDirectory}`,
        sourcePath,
      ],
      { cwd: root, env: processEnv, timeout: 120_000, maxBuffer: 20 * 1024 * 1024 },
    );
    stdout = result.stdout;
    stderr = result.stderr;
  } catch (error) {
    success = false;
    const result = error as Error & { stdout?: string; stderr?: string };
    stdout = result.stdout ?? '';
    stderr = result.stderr ?? result.message;
  }

  const log = [stdout, stderr].filter(Boolean).join('\n').trim();
  const pdfPath = path.join(buildDirectory, `${path.basename(entryFile, path.extname(entryFile))}.pdf`);
  let pdfData: Uint8Array | undefined;
  try {
    pdfData = new Uint8Array(await fs.readFile(pdfPath));
  } catch {
    success = false;
  }

  return {
    success,
    durationMs: Date.now() - startedAt,
    log,
    pdfData,
    diagnostics: parseDiagnostics(log),
    compiledAt: Date.now(),
  };
}

export async function forwardSyncLatex(
  sourceFile: string,
  line: number,
  column: number,
  entryFile: string,
): Promise<ForwardSyncResult | null> {
  const synctex = await findExecutable('synctex');
  if (!synctex) return null;
  const root = requireProjectRoot();
  const pdfPath = path.join(root, '.workbench-build', `${path.basename(entryFile, path.extname(entryFile))}.pdf`);
  const sourcePath = resolveProjectPath(sourceFile);
  const result = await execFileAsync(synctex, ['view', '-i', `${line}:${column}:${sourcePath}`, '-o', pdfPath], {
    cwd: root,
    env: processEnv,
    timeout: 10_000,
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
  const values = parseSyncOutput(output);
  const page = Number(values.get('page'));
  const x = Number(values.get('x'));
  const y = Number(values.get('y'));
  return Number.isFinite(page) && Number.isFinite(x) && Number.isFinite(y) ? { page, x, y } : null;
}

export async function inverseSyncLatex(
  page: number,
  x: number,
  y: number,
  entryFile: string,
): Promise<InverseSyncResult | null> {
  const synctex = await findExecutable('synctex');
  if (!synctex) return null;
  const root = requireProjectRoot();
  const pdfPath = path.join(root, '.workbench-build', `${path.basename(entryFile, path.extname(entryFile))}.pdf`);
  const result = await execFileAsync(synctex, ['edit', '-o', `${page}:${x}:${y}:${pdfPath}`], {
    cwd: root,
    env: processEnv,
    timeout: 10_000,
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
  const values = parseSyncOutput(output);
  const input = values.get('input');
  const line = Number(values.get('line'));
  const column = Number(values.get('column'));
  if (!input || !Number.isFinite(line)) return null;
  const relative = path.relative(root, input);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return {
    file: normalizeRelativePath(input),
    line,
    column: Number.isFinite(column) && column > 0 ? column : 1,
  };
}

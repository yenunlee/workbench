import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron';
import path from 'node:path';
import {
  compileLatexProject,
  createLatexEntry,
  createLatexProject,
  deleteLatexProject,
  deleteLatexEntry,
  downloadLatexPdf,
  forwardSyncLatex,
  initializeLatexProject,
  inverseSyncLatex,
  listLatexProjects,
  openLatexEntry,
  openLatexProject,
  readLatexFile,
  refreshLatexProject,
  readLatexProjectPdf,
  renameLatexEntry,
  revealLatexProject,
  switchLatexProject,
  updateLatexProjectInfo,
  uploadLatexEntries,
  writeLatexFile,
} from './latex-service';
import {
  clearPaperOpenAIKey,
  categorizeWorksheet,
  deleteIndexedQuestionAsset,
  deleteWorksheet,
  exportWorksheetPdf,
  exportAcademicPaperSelection,
  getPaperAIStatus,
  listAcademicPapers,
  listIndexedPaperQuestions,
  listWorksheets,
  openAcademicPaper,
  openWorksheet,
  readAcademicPaperPdf,
  readWorksheetPdf,
  revealAcademicPaperArchive,
  revealWorksheets,
  setPaperOpenAIKey,
  transcribeAcademicPaper,
  updateIndexedQuestionAsset,
  updateIndexedQuestionSource,
  updateIndexedQuestionTopics,
} from './papers-service';
import type { PaperExportOptions, PaperIndexProgress, PaperSelectionItem } from '../shared/latex-types';
import type { LatexProjectInfoUpdate } from '../shared/latex-types';

function registerLatexHandlers() {
  ipcMain.handle('latex:initialize', () => initializeLatexProject());
  ipcMain.handle('latex:list-projects', () => listLatexProjects());
  ipcMain.handle('latex:read-project-pdf', (_event, root: string, entryFile: string) => readLatexProjectPdf(root, entryFile));
  ipcMain.handle('latex:open-project', () => openLatexProject());
  ipcMain.handle('latex:create-project', (_event, name: string) => createLatexProject(name));
  ipcMain.handle('latex:update-project-info', (_event, root: string, update: LatexProjectInfoUpdate) => updateLatexProjectInfo(root, update));
  ipcMain.handle('latex:delete-project', (_event, root: string) => deleteLatexProject(root));
  ipcMain.handle('latex:switch-project', (_event, root: string) => switchLatexProject(root));
  ipcMain.handle('latex:refresh-project', () => refreshLatexProject());
  ipcMain.handle('latex:read-file', (_event, relativePath: string) => readLatexFile(relativePath));
  ipcMain.handle('latex:write-file', (_event, relativePath: string, contents: string) =>
    writeLatexFile(relativePath, contents),
  );
  ipcMain.handle('latex:create-entry', (_event, kind: 'file' | 'directory', parentPath?: string, name?: string) =>
    createLatexEntry(kind, parentPath, name),
  );
  ipcMain.handle('latex:rename-entry', (_event, relativePath: string, name: string) => renameLatexEntry(relativePath, name));
  ipcMain.handle('latex:delete-entry', (_event, relativePath: string) => deleteLatexEntry(relativePath));
  ipcMain.handle('latex:upload-entries', (_event, parentPath?: string) => uploadLatexEntries(parentPath));
  ipcMain.handle('latex:open-entry', (_event, relativePath: string) => openLatexEntry(relativePath));
  ipcMain.handle('latex:reveal-project', () => revealLatexProject());
  ipcMain.handle('latex:compile', (_event, entryFile: string) => compileLatexProject(entryFile));
  ipcMain.handle('latex:download-pdf', (_event, data: Uint8Array, suggestedName: string) => downloadLatexPdf(data, suggestedName));
  ipcMain.handle(
    'latex:forward-sync',
    (_event, sourceFile: string, line: number, column: number, entryFile: string) =>
      forwardSyncLatex(sourceFile, line, column, entryFile),
  );
  ipcMain.handle(
    'latex:inverse-sync',
    (_event, page: number, x: number, y: number, entryFile: string) =>
      inverseSyncLatex(page, x, y, entryFile),
  );
}

function registerPaperHandlers() {
  ipcMain.handle('papers:list', () => listAcademicPapers());
  ipcMain.handle('papers:list-questions', () => listIndexedPaperQuestions());
  ipcMain.handle('papers:update-question-topics', (_event, questionId: string, topics: string[]) => updateIndexedQuestionTopics(questionId, topics));
  ipcMain.handle('papers:update-question-source', (_event, questionId: string, text: string) => updateIndexedQuestionSource(questionId, text));
  ipcMain.handle('papers:update-question-asset', (_event, questionId: string, assetId: string | null, bytes: Uint8Array, originalName: string) => updateIndexedQuestionAsset(questionId, assetId, bytes, originalName));
  ipcMain.handle('papers:delete-question-asset', (_event, questionId: string, assetId: string) => deleteIndexedQuestionAsset(questionId, assetId));
  ipcMain.handle('papers:read-pdf', (_event, relativePath: string) => readAcademicPaperPdf(relativePath));
  ipcMain.handle('papers:open', (_event, relativePath: string) => openAcademicPaper(relativePath));
  ipcMain.handle('papers:reveal-archive', () => revealAcademicPaperArchive());
  ipcMain.handle('papers:ai-status', () => getPaperAIStatus());
  ipcMain.handle('papers:set-api-key', (_event, apiKey: string) => setPaperOpenAIKey(apiKey));
  ipcMain.handle('papers:clear-api-key', () => clearPaperOpenAIKey());
  ipcMain.handle('papers:transcribe', (event, paperId: string) => transcribeAcademicPaper(
    paperId,
    (progress: PaperIndexProgress) => {
      if (!event.sender.isDestroyed()) event.sender.send('papers:index-progress', progress);
    },
  ));
  ipcMain.handle('papers:export-selection', (_event, selection: PaperSelectionItem[], options: PaperExportOptions) => exportAcademicPaperSelection(selection, options));
  ipcMain.handle('papers:list-worksheets', () => listWorksheets());
  ipcMain.handle('papers:read-worksheet-pdf', (_event, id: string) => readWorksheetPdf(id));
  ipcMain.handle(
    'papers:export-worksheet',
    (_event, data: Uint8Array, title: string, category: string, sourceProject: string, sourceRoot?: string, sourceEntryFile?: string) =>
      exportWorksheetPdf(data, title, category, sourceProject, sourceRoot, sourceEntryFile),
  );
  ipcMain.handle('papers:open-worksheet', (_event, id: string) => openWorksheet(id));
  ipcMain.handle('papers:categorize-worksheet', (_event, id: string, category: string) => categorizeWorksheet(id, category));
  ipcMain.handle('papers:delete-worksheet', (_event, id: string) => deleteWorksheet(id));
  ipcMain.handle('papers:reveal-worksheets', () => revealWorksheets());
}

function registerSystemHandlers() {
  ipcMain.handle('system:open-external', async (_event, value: string) => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'teaching.eng.cam.ac.uk') {
      throw new Error('Only verified Cambridge syllabus links can be opened here.');
    }
    await shell.openExternal(url.toString());
  });
}

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 820,
    minHeight: 580,
    show: false,
    title: 'Workbench',
    // Use a full-size content title bar so the Codex-style control beside the
    // traffic lights receives real pointer events instead of the native inset.
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 14, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#181818' : '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }
};

void app.whenReady().then(() => {
  registerLatexHandlers();
  registerPaperHandlers();
  registerSystemHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

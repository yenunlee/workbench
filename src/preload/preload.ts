import { contextBridge, ipcRenderer } from 'electron';
import type { PaperIndexProgress } from '../shared/latex-types';

contextBridge.exposeInMainWorld('workbench', {
  platform: process.platform,
  version: '0.4.0',
  system: {
    openExternal: (url: string) => ipcRenderer.invoke('system:open-external', url),
  },
  latex: {
    initialize: () => ipcRenderer.invoke('latex:initialize'),
    listProjects: () => ipcRenderer.invoke('latex:list-projects'),
    readProjectPdf: (root: string, entryFile: string) => ipcRenderer.invoke('latex:read-project-pdf', root, entryFile),
    openProject: () => ipcRenderer.invoke('latex:open-project'),
    createProject: (name: string) => ipcRenderer.invoke('latex:create-project', name),
    updateProjectInfo: (root: string, update: import('../shared/latex-types').LatexProjectInfoUpdate) => ipcRenderer.invoke('latex:update-project-info', root, update),
    deleteProject: (root: string) => ipcRenderer.invoke('latex:delete-project', root),
    switchProject: (root: string) => ipcRenderer.invoke('latex:switch-project', root),
    refreshProject: () => ipcRenderer.invoke('latex:refresh-project'),
    readFile: (relativePath: string) => ipcRenderer.invoke('latex:read-file', relativePath),
    writeFile: (relativePath: string, contents: string) =>
      ipcRenderer.invoke('latex:write-file', relativePath, contents),
    createEntry: (kind: 'file' | 'directory', parentPath?: string, name?: string) =>
      ipcRenderer.invoke('latex:create-entry', kind, parentPath, name),
    renameEntry: (relativePath: string, name: string) => ipcRenderer.invoke('latex:rename-entry', relativePath, name),
    deleteEntry: (relativePath: string) => ipcRenderer.invoke('latex:delete-entry', relativePath),
    uploadEntries: (parentPath?: string) => ipcRenderer.invoke('latex:upload-entries', parentPath),
    openEntry: (relativePath: string) => ipcRenderer.invoke('latex:open-entry', relativePath),
    revealProject: () => ipcRenderer.invoke('latex:reveal-project'),
    compile: (entryFile: string) => ipcRenderer.invoke('latex:compile', entryFile),
    downloadPdf: (data: Uint8Array, suggestedName: string) => ipcRenderer.invoke('latex:download-pdf', data, suggestedName),
    forwardSync: (sourceFile: string, line: number, column: number, entryFile: string) =>
      ipcRenderer.invoke('latex:forward-sync', sourceFile, line, column, entryFile),
    inverseSync: (page: number, x: number, y: number, entryFile: string) =>
      ipcRenderer.invoke('latex:inverse-sync', page, x, y, entryFile),
  },
  papers: {
    list: () => ipcRenderer.invoke('papers:list'),
    listQuestions: () => ipcRenderer.invoke('papers:list-questions'),
    updateQuestionTopics: (questionId: string, topics: string[]) => ipcRenderer.invoke('papers:update-question-topics', questionId, topics),
    updateQuestionSource: (questionId: string, text: string) => ipcRenderer.invoke('papers:update-question-source', questionId, text),
    updateQuestionAsset: (questionId: string, assetId: string | null, bytes: Uint8Array, originalName: string) => ipcRenderer.invoke('papers:update-question-asset', questionId, assetId, bytes, originalName),
    deleteQuestionAsset: (questionId: string, assetId: string) => ipcRenderer.invoke('papers:delete-question-asset', questionId, assetId),
    readPdf: (relativePath: string) => ipcRenderer.invoke('papers:read-pdf', relativePath),
    open: (relativePath: string) => ipcRenderer.invoke('papers:open', relativePath),
    revealArchive: () => ipcRenderer.invoke('papers:reveal-archive'),
    getAIStatus: () => ipcRenderer.invoke('papers:ai-status'),
    setApiKey: (apiKey: string) => ipcRenderer.invoke('papers:set-api-key', apiKey),
    clearApiKey: () => ipcRenderer.invoke('papers:clear-api-key'),
    transcribe: (paperId: string) => ipcRenderer.invoke('papers:transcribe', paperId),
    onIndexProgress: (callback: (progress: PaperIndexProgress) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: PaperIndexProgress) => callback(progress);
      ipcRenderer.on('papers:index-progress', listener);
      return () => ipcRenderer.removeListener('papers:index-progress', listener);
    },
    exportSelection: (selection: import('../shared/latex-types').PaperSelectionItem[], options: import('../shared/latex-types').PaperExportOptions) => ipcRenderer.invoke('papers:export-selection', selection, options),
    listWorksheets: () => ipcRenderer.invoke('papers:list-worksheets'),
    readWorksheetPdf: (id: string) => ipcRenderer.invoke('papers:read-worksheet-pdf', id),
    exportWorksheet: (data: Uint8Array, title: string, category: string, sourceProject: string, sourceRoot?: string, sourceEntryFile?: string) => ipcRenderer.invoke('papers:export-worksheet', data, title, category, sourceProject, sourceRoot, sourceEntryFile),
    openWorksheet: (id: string) => ipcRenderer.invoke('papers:open-worksheet', id),
    categorizeWorksheet: (id: string, category: string) => ipcRenderer.invoke('papers:categorize-worksheet', id, category),
    deleteWorksheet: (id: string) => ipcRenderer.invoke('papers:delete-worksheet', id),
    revealWorksheets: () => ipcRenderer.invoke('papers:reveal-worksheets'),
  },
});

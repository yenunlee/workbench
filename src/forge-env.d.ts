/// <reference types="vite/client" />

import type {
  ForwardSyncResult,
  InverseSyncResult,
  IndexedPaperQuestion,
  LatexCompileResult,
  LatexPdfDownloadResult,
  LatexProject,
  LatexProjectInfoUpdate,
  LatexProjectSummary,
  PaperCatalog,
  PaperAIStatus,
  PaperExportResult,
  PaperExportOptions,
  PaperIndexProgress,
  PaperSelectionItem,
  PaperTranscription,
  WorksheetRecord,
} from './shared/latex-types';

declare global {
  const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
  const MAIN_WINDOW_VITE_NAME: string;

  interface Window {
    workbench: {
      platform: NodeJS.Platform;
      version: string;
      system: {
        openExternal: (url: string) => Promise<void>;
      };
      latex: {
        initialize: () => Promise<LatexProject | null>;
        listProjects: () => Promise<LatexProjectSummary[]>;
        readProjectPdf: (root: string, entryFile: string) => Promise<Uint8Array>;
        openProject: () => Promise<LatexProject | null>;
        createProject: (name: string) => Promise<LatexProject>;
        updateProjectInfo: (root: string, update: LatexProjectInfoUpdate) => Promise<LatexProjectSummary>;
        deleteProject: (root: string) => Promise<LatexProject | null>;
        switchProject: (root: string) => Promise<LatexProject>;
        refreshProject: () => Promise<LatexProject>;
        readFile: (relativePath: string) => Promise<string>;
        writeFile: (relativePath: string, contents: string) => Promise<{ savedAt: number }>;
        createEntry: (kind: 'file' | 'directory', parentPath?: string, name?: string) => Promise<LatexProject>;
        renameEntry: (relativePath: string, name: string) => Promise<LatexProject>;
        deleteEntry: (relativePath: string) => Promise<LatexProject>;
        uploadEntries: (parentPath?: string) => Promise<LatexProject | null>;
        openEntry: (relativePath: string) => Promise<void>;
        revealProject: () => Promise<void>;
        compile: (entryFile: string) => Promise<LatexCompileResult>;
        downloadPdf: (data: Uint8Array, suggestedName: string) => Promise<LatexPdfDownloadResult>;
        forwardSync: (
          sourceFile: string,
          line: number,
          column: number,
          entryFile: string,
        ) => Promise<ForwardSyncResult | null>;
        inverseSync: (
          page: number,
          x: number,
          y: number,
          entryFile: string,
        ) => Promise<InverseSyncResult | null>;
      };
      papers: {
        list: () => Promise<PaperCatalog>;
        listQuestions: () => Promise<IndexedPaperQuestion[]>;
        updateQuestionTopics: (questionId: string, topics: string[]) => Promise<IndexedPaperQuestion>;
        updateQuestionSource: (questionId: string, text: string) => Promise<IndexedPaperQuestion>;
        updateQuestionAsset: (questionId: string, assetId: string | null, bytes: Uint8Array, originalName: string) => Promise<IndexedPaperQuestion>;
        deleteQuestionAsset: (questionId: string, assetId: string) => Promise<IndexedPaperQuestion>;
        readPdf: (relativePath: string) => Promise<Uint8Array>;
        open: (relativePath: string) => Promise<void>;
        revealArchive: () => Promise<void>;
        getAIStatus: () => Promise<PaperAIStatus>;
        setApiKey: (apiKey: string) => Promise<PaperAIStatus>;
        clearApiKey: () => Promise<PaperAIStatus>;
        transcribe: (paperId: string) => Promise<PaperTranscription>;
        onIndexProgress: (callback: (progress: PaperIndexProgress) => void) => () => void;
        exportSelection: (selection: PaperSelectionItem[], options: PaperExportOptions) => Promise<PaperExportResult>;
        listWorksheets: () => Promise<WorksheetRecord[]>;
        readWorksheetPdf: (id: string) => Promise<Uint8Array>;
        exportWorksheet: (data: Uint8Array, title: string, category: string, sourceProject: string, sourceRoot?: string, sourceEntryFile?: string) => Promise<WorksheetRecord>;
        openWorksheet: (id: string) => Promise<void>;
        categorizeWorksheet: (id: string, category: string) => Promise<WorksheetRecord>;
        deleteWorksheet: (id: string) => Promise<void>;
        revealWorksheets: () => Promise<void>;
      };
    };
  }
}

export {};

export type LatexFileNode = {
  name: string;
  path: string;
  type: 'file' | 'directory';
  editable?: boolean;
  children?: LatexFileNode[];
};

export type LatexProject = {
  name: string;
  root: string;
  entryFile: string;
  files: LatexFileNode[];
  engine: {
    latexmk: string | null;
    synctex: string | null;
    label: string;
  };
};

export type LatexProjectSummary = {
  name: string;
  documentTitle: string;
  root: string;
  entryFile: string;
  fileCount: number;
  lastOpenedAt: number;
  pdfAvailable: boolean;
  pdfUpdatedAt?: number;
};

export type LatexProjectInfoUpdate = {
  name: string;
  documentTitle: string;
};

export type LatexDiagnostic = {
  file?: string;
  line?: number;
  message: string;
  severity: 'error' | 'warning';
};

export type LatexCompileResult = {
  success: boolean;
  durationMs: number;
  log: string;
  pdfData?: Uint8Array;
  diagnostics: LatexDiagnostic[];
  compiledAt: number;
};

export type LatexPdfDownloadResult = {
  filePath: string;
};

export type ForwardSyncResult = {
  page: number;
  x: number;
  y: number;
};

export type InverseSyncResult = {
  file: string;
  line: number;
  column: number;
};

export type PaperKind = 'practice' | 'tripos';

export type AcademicPaper = {
  id: string;
  kind: PaperKind;
  coursePaper: '1P1' | '1P2' | '1P3' | '1P4';
  subjectKey: string;
  subject: string;
  number?: number;
  year?: number;
  title: string;
  sourceUrl: string;
  relativePath: string;
  downloaded: boolean;
  size: number;
  topics: string[];
  transcribed: boolean;
};

export type PaperCatalog = {
  schemaVersion: number;
  source: string;
  syncedAt: number;
  root: string;
  papers: AcademicPaper[];
};

export type PaperQuestion = {
  id: string;
  label: string;
  order: number;
  text: string;
  topics: string[];
  syllabusCodes: string[];
  assets: PaperQuestionAsset[];
};

export type PaperQuestionAsset = {
  id: string;
  fileName: string;
  path: string;
  description: string;
  width: number;
  height: number;
};

export type IndexedPaperQuestion = PaperQuestion & {
  paperId: string;
  paperTitle: string;
  coursePaper: AcademicPaper['coursePaper'];
  kind: PaperKind;
  year?: number;
};

export type PaperTranscription = {
  paperId: string;
  outputDirectory: string;
  texPath: string;
  questionCount: number;
  assetCount: number;
  localPageCount: number;
  aiPageCount: number;
  topics: string[];
  questions: PaperQuestion[];
  completedAt: number;
};

export type PaperIndexProgress = {
  paperId: string;
  stage: 'preparing' | 'analyzing' | 'finalizing' | 'complete';
  completedPages: number;
  totalPages: number;
};

export type PaperExportResult = {
  relativePath: string;
  paperCount: number;
  questionCount: number;
};

export type PaperExportOptions = {
  showTopicTag: boolean;
  showSourceCode: boolean;
  autoNumberQuestions: boolean;
};

export type PaperSelectionItem = {
  kind: 'paper' | 'question';
  id: string;
};

export type PaperAIStatus = {
  configured: boolean;
  encryptionAvailable: boolean;
  model: string;
};

export type WorksheetRecord = {
  id: string;
  title: string;
  fileName: string;
  category: string;
  sourceProject: string;
  sourceRoot?: string;
  sourceEntryFile?: string;
  createdAt: number;
  size: number;
};

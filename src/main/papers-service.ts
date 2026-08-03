import { app, safeStorage, shell } from 'electron';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import sharp from 'sharp';
import type {
  AcademicPaper,
  IndexedPaperQuestion,
  PaperAIStatus,
  PaperCatalog,
  PaperExportOptions,
  PaperExportResult,
  PaperIndexProgress,
  PaperQuestion,
  PaperQuestionAsset,
  PaperSelectionItem,
  PaperTranscription,
  WorksheetRecord,
} from '../shared/latex-types';
import {
  dominantPartIa1P4Topic,
  questionDatabaseTopicPresets,
  syllabusTopicsForPaper,
  type PartIAPaperCode,
} from '../shared/part-ia-syllabus';
import { getActiveLatexProjectRoot } from './latex-service';

const execFileAsync = promisify(execFile);
const openAIModel = 'gpt-5.6-sol';
const pageAnalysisSchemaVersion = 3;
const openAIRequestTimeoutMs = 180_000;
const openAIMaxAttempts = 3;

const courseTopics: Record<string, string[]> = {
  '1P1': ['Mechanics', 'Mechanical Vibrations', 'Thermodynamics', 'Fluid mechanics'],
  '1P2': ['Structures', 'Materials'],
  '1P3': ['Circuits', 'Electronics', 'Electromagnetism'],
  '1P4': ['Mathematics', 'Computing'],
};

function indexTopicsForPaper(coursePaper: string, fallback: string[]) {
  if (coursePaper !== '1P4') return fallback.length ? fallback : courseTopics[coursePaper] ?? [];
  return questionDatabaseTopicPresets
    .filter((preset) => preset.paper === '1P4')
    .map((preset) => preset.label);
}

const topicKeywords: Array<[string, string[]]> = [
  ['Mechanics', ['force', 'momentum', 'velocity', 'acceleration', 'rigid body', 'friction']],
  ['Mechanical Vibrations', ['vibration', 'oscillation', 'damping', 'natural frequency']],
  ['Thermodynamics', ['entropy', 'enthalpy', 'temperature', 'heat engine', 'ideal gas']],
  ['Fluid mechanics', ['fluid', 'bernoulli', 'viscosity', 'reynolds', 'flow rate']],
  ['Structures', ['beam', 'bending', 'stress', 'strain', 'truss', 'deflection']],
  ['Materials', ['crystal', 'alloy', 'fracture', 'yield', 'polymer', 'microstructure']],
  ['Circuits', ['circuit', 'resistor', 'capacitor', 'inductor', 'voltage', 'current']],
  ['Electronics', ['transistor', 'diode', 'amplifier', 'logic gate', 'semiconductor']],
  ['Electromagnetism', ['magnetic', 'electric field', 'maxwell', 'flux', 'induction']],
  ['Mathematics', ['matrix', 'differential equation', 'integral', 'complex number', 'fourier']],
  ['Computing', ['algorithm', 'program', 'binary', 'data structure', 'complexity']],
];

type PageFigure = {
  marker: string;
  description: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type PageBlock = {
  questionLabel: string;
  isContinuation: boolean;
  latex: string;
  topics: string[];
  syllabusCodes: string[];
  figures: PageFigure[];
};

type PageTranscription = {
  blocks: PageBlock[];
};

type PageAnalysisSource = 'local' | 'ai';

type DeterministicPageAnalysis = {
  analysis: PageTranscription;
  confident: boolean;
  reason: string;
};

type FigureAudit = {
  figures: PageFigure[];
};

type PageAnalysisCache = {
  schemaVersion: number;
  model: string;
  paperId: string;
  pageNumber: number;
  source?: PageAnalysisSource;
  analysis: PageTranscription;
};

type DatabaseQuestionRow = Record<string, string | number | null>;

function archiveRoot() {
  return path.join(app.getPath('documents'), 'Workbench', 'Papers', 'Part IA');
}

function catalogPath() {
  return path.join(archiveRoot(), 'catalog.json');
}

function databasePath() {
  return path.join(archiveRoot(), 'papers.sqlite');
}

function worksheetsRoot() {
  return path.join(app.getPath('documents'), 'Workbench', 'Papers', 'Worksheets');
}

function worksheetsIndexPath() {
  return path.join(worksheetsRoot(), 'worksheets.json');
}

const worksheetPaperCategories = new Set<PartIAPaperCode>(['1P1', '1P2', '1P3', '1P4']);

function normalizeWorksheetCategory(value: string) {
  const normalized = value.trim().replace(/\s+/g, ' ');
  const paperCode = normalized.toUpperCase() as PartIAPaperCode;
  if (worksheetPaperCategories.has(paperCode)) return paperCode;
  const legacyTopic = questionDatabaseTopicPresets.find((preset) => preset.label.toLowerCase() === normalized.toLowerCase());
  if (legacyTopic) return legacyTopic.paper;
  return 'General';
}

function secretPath() {
  return path.join(app.getPath('userData'), 'secrets', 'papers.json');
}

function resolveWorksheetFile(fileName: string) {
  if (path.basename(fileName) !== fileName || path.extname(fileName).toLowerCase() !== '.pdf') {
    throw new Error('The worksheet index contains an invalid file path.');
  }
  return path.join(worksheetsRoot(), fileName);
}

async function readWorksheetIndex(): Promise<WorksheetRecord[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(worksheetsIndexPath(), 'utf8')) as { worksheets?: WorksheetRecord[] };
    return Array.isArray(parsed.worksheets)
      ? parsed.worksheets.map((worksheet) => ({ ...worksheet, category: normalizeWorksheetCategory(worksheet.category) }))
      : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function writeWorksheetIndex(worksheets: WorksheetRecord[]) {
  await fs.mkdir(worksheetsRoot(), { recursive: true });
  await fs.writeFile(worksheetsIndexPath(), `${JSON.stringify({ schemaVersion: 1, worksheets }, null, 2)}\n`, 'utf8');
}

function safeWorksheetName(value: string) {
  return value.trim().replace(/\.pdf$/i, '').replace(/[/:\\\0]/g, '-').replace(/\s+/g, ' ').slice(0, 100) || 'Untitled worksheet';
}

async function availableWorksheetFileName(title: string) {
  const base = safeWorksheetName(title);
  let candidate = `${base}.pdf`;
  let suffix = 2;
  while (true) {
    try {
      await fs.access(path.join(worksheetsRoot(), candidate));
      candidate = `${base} ${suffix}.pdf`;
      suffix += 1;
    } catch {
      return candidate;
    }
  }
}

function resolveArchivePath(relativePath: string) {
  const root = archiveRoot();
  const resolved = path.resolve(root, relativePath);
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Paper path is outside the archive.');
  return resolved;
}

function ensureAssetColumns(database: DatabaseSync) {
  const columns = new Set(
    (database.prepare('PRAGMA table_info(assets)').all() as Array<{ name: string }>).map((column) => column.name),
  );
  const migrations: Array<[string, string]> = [
    ['question_id', 'ALTER TABLE assets ADD COLUMN question_id TEXT'],
    ['description', "ALTER TABLE assets ADD COLUMN description TEXT NOT NULL DEFAULT ''"],
    ['width', 'ALTER TABLE assets ADD COLUMN width INTEGER NOT NULL DEFAULT 0'],
    ['height', 'ALTER TABLE assets ADD COLUMN height INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [column, statement] of migrations) {
    if (!columns.has(column)) database.exec(statement);
  }
}

function ensureQuestionColumns(database: DatabaseSync) {
  const columns = new Set(
    (database.prepare('PRAGMA table_info(questions)').all() as Array<{ name: string }>).map((column) => column.name),
  );
  if (!columns.has('syllabus_codes_json')) {
    database.exec("ALTER TABLE questions ADD COLUMN syllabus_codes_json TEXT NOT NULL DEFAULT '[]'");
  }
}

function ensureQuestionAssetOverrideColumns(database: DatabaseSync) {
  const columns = new Set(
    (database.prepare('PRAGMA table_info(question_asset_overrides)').all() as Array<{ name: string }>).map((column) => column.name),
  );
  if (!columns.has('deleted')) {
    database.exec('ALTER TABLE question_asset_overrides ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0');
  }
}

function openDatabase() {
  const database = new DatabaseSync(databasePath());
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      course_paper TEXT NOT NULL,
      subject TEXT NOT NULL,
      year INTEGER,
      title TEXT NOT NULL,
      relative_path TEXT NOT NULL,
      source_url TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS transcriptions (
      paper_id TEXT PRIMARY KEY REFERENCES papers(id),
      output_directory TEXT NOT NULL,
      tex_path TEXT NOT NULL,
      question_count INTEGER NOT NULL,
      asset_count INTEGER NOT NULL,
      topics_json TEXT NOT NULL,
      completed_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL REFERENCES papers(id),
      label TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      text TEXT NOT NULL,
      topics_json TEXT NOT NULL,
      syllabus_codes_json TEXT NOT NULL DEFAULT '[]'
    );
    CREATE INDEX IF NOT EXISTS questions_paper_id ON questions(paper_id);
    CREATE TABLE IF NOT EXISTS question_topic_overrides (
      question_id TEXT PRIMARY KEY,
      topics_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS question_source_overrides (
      question_id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS question_asset_overrides (
      asset_id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL,
      path TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS question_asset_overrides_question_id ON question_asset_overrides(question_id);
    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL REFERENCES papers(id),
      question_id TEXT,
      kind TEXT NOT NULL,
      path TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS assets_paper_id ON assets(paper_id);
  `);
  ensureAssetColumns(database);
  ensureQuestionColumns(database);
  ensureQuestionAssetOverrideColumns(database);
  database.exec('CREATE INDEX IF NOT EXISTS assets_question_id ON assets(question_id)');
  return database;
}

function paperTopics(paper: Pick<AcademicPaper, 'kind' | 'coursePaper' | 'subject'>) {
  return paper.kind === 'practice' ? [paper.subject] : courseTopics[paper.coursePaper] ?? [];
}

async function readCatalogFile(): Promise<PaperCatalog> {
  const parsed = JSON.parse(await fs.readFile(catalogPath(), 'utf8')) as PaperCatalog;
  const database = openDatabase();
  const insert = database.prepare(`
    INSERT INTO papers (id, kind, course_paper, subject, year, title, relative_path, source_url, size)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      kind = excluded.kind,
      course_paper = excluded.course_paper,
      subject = excluded.subject,
      year = excluded.year,
      title = excluded.title,
      relative_path = excluded.relative_path,
      source_url = excluded.source_url,
      size = excluded.size
  `);
  database.exec('BEGIN');
  try {
    for (const paper of parsed.papers) {
      insert.run(
        paper.id,
        paper.kind,
        paper.coursePaper,
        paper.subject,
        paper.year ?? null,
        paper.title,
        paper.relativePath,
        paper.sourceUrl,
        paper.size ?? 0,
      );
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    database.close();
    throw error;
  }
  const transcribed = new Set(
    database.prepare('SELECT paper_id FROM transcriptions').all().map((row) => String(row.paper_id)),
  );
  database.close();
  return {
    ...parsed,
    root: archiveRoot(),
    papers: parsed.papers.map((paper) => ({
      ...paper,
      topics: paperTopics(paper),
      transcribed: transcribed.has(paper.id),
    })),
  };
}

export async function listAcademicPapers() {
  try {
    return await readCatalogFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return {
      schemaVersion: 1,
      source: 'https://camcribs.com/ia',
      syncedAt: 0,
      root: archiveRoot(),
      papers: [],
    } satisfies PaperCatalog;
  }
}

function assetsForQuestion(database: DatabaseSync, questionId: string): PaperQuestionAsset[] {
  const rows = database.prepare(`
    SELECT id, path, description, width, height
    FROM assets
    WHERE question_id = ? AND kind = 'figure'
    ORDER BY id ASC
  `).all(questionId) as DatabaseQuestionRow[];
  return rows.map((row) => ({
    id: String(row.id),
    fileName: path.basename(String(row.path)),
    path: String(row.path),
    description: String(row.description ?? ''),
    width: Number(row.width ?? 0),
    height: Number(row.height ?? 0),
  }));
}

function indexedQuestionFromRow(database: DatabaseSync, row: DatabaseQuestionRow): IndexedPaperQuestion {
  const coursePaper = String(row.course_paper) as AcademicPaper['coursePaper'];
  const label = String(row.label);
  const sourceOverride = database.prepare('SELECT text FROM question_source_overrides WHERE question_id = ?')
    .get(String(row.id)) as DatabaseQuestionRow | undefined;
  const text = stripDuplicatedQuestionLabel(String(sourceOverride?.text ?? row.text), label);
  const storedSyllabusCodes = JSON.parse(String(row.syllabus_codes_json ?? '[]')) as string[];
  const syllabusCodes = storedSyllabusCodes.length ? storedSyllabusCodes : classifySyllabusCodes(text, coursePaper);
  const topicOverride = database.prepare('SELECT topics_json FROM question_topic_overrides WHERE question_id = ?')
    .get(String(row.id)) as DatabaseQuestionRow | undefined;
  let topics = JSON.parse(String(topicOverride?.topics_json ?? row.topics_json)) as string[];
  if (!topicOverride && coursePaper === '1P1' && isMechanicalVibrationQuestion(text, syllabusCodes)) {
    topics = ['Mechanical Vibrations'];
  }
  if (!topicOverride && coursePaper === '1P4') {
    const dominantTopic = dominantPartIa1P4Topic(text, syllabusCodes, topics);
    if (dominantTopic && dominantTopic !== 'Mathematics') topics = [dominantTopic];
  }
  return {
    id: String(row.id),
    paperId: String(row.paper_id),
    label,
    order: Number(row.sort_order),
    text,
    topics,
    syllabusCodes,
    assets: assetsForQuestion(database, String(row.id)),
    paperTitle: String(row.title),
    coursePaper,
    kind: String(row.kind) as AcademicPaper['kind'],
    year: row.year === null ? undefined : Number(row.year),
  };
}

export async function listIndexedPaperQuestions(): Promise<IndexedPaperQuestion[]> {
  await fs.mkdir(archiveRoot(), { recursive: true });
  const database = openDatabase();
  try {
    const rows = database.prepare(`
      SELECT
        questions.id,
        questions.paper_id,
        questions.label,
        questions.sort_order,
        questions.text,
        questions.topics_json,
        questions.syllabus_codes_json,
        papers.title,
        papers.course_paper,
        papers.kind,
        papers.year
      FROM questions
      INNER JOIN papers ON papers.id = questions.paper_id
      ORDER BY papers.year DESC, papers.title ASC, questions.sort_order ASC
    `).all() as DatabaseQuestionRow[];
    return rows.map((row) => indexedQuestionFromRow(database, row));
  } finally {
    database.close();
  }
}

function applyStoredQuestionTopicOverrides(questions: PaperQuestion[]) {
  const database = openDatabase();
  try {
    const findOverride = database.prepare(
      'SELECT topics_json FROM question_topic_overrides WHERE question_id = ?',
    );
    for (const question of questions) {
      const row = findOverride.get(question.id) as DatabaseQuestionRow | undefined;
      if (row) question.topics = JSON.parse(String(row.topics_json)) as string[];
    }
  } finally {
    database.close();
  }
}

function applyStoredQuestionSourceOverrides(questions: PaperQuestion[]) {
  const database = openDatabase();
  try {
    const findOverride = database.prepare(
      'SELECT text FROM question_source_overrides WHERE question_id = ?',
    );
    for (const question of questions) {
      const row = findOverride.get(question.id) as DatabaseQuestionRow | undefined;
      if (row) question.text = String(row.text);
    }
  } finally {
    database.close();
  }
}

function applyStoredQuestionAssetOverrides(questions: PaperQuestion[]) {
  const database = openDatabase();
  try {
    const findOverrides = database.prepare(`
      SELECT asset_id, path, description, width, height, deleted
      FROM question_asset_overrides
      WHERE question_id = ?
      ORDER BY updated_at ASC
    `);
    for (const question of questions) {
      const rows = findOverrides.all(question.id) as DatabaseQuestionRow[];
      for (const row of rows) {
        if (Number(row.deleted ?? 0)) {
          question.assets = question.assets.filter((candidate) => candidate.id !== String(row.asset_id));
          continue;
        }
        const asset: PaperQuestionAsset = {
          id: String(row.asset_id),
          fileName: path.basename(String(row.path)),
          path: String(row.path),
          description: String(row.description ?? ''),
          width: Number(row.width ?? 0),
          height: Number(row.height ?? 0),
        };
        const existingIndex = question.assets.findIndex((candidate) => candidate.id === asset.id);
        if (existingIndex >= 0) question.assets[existingIndex] = asset;
        else question.assets.push(asset);
      }
    }
  } finally {
    database.close();
  }
}

export async function updateIndexedQuestionSource(questionId: string, text: string): Promise<IndexedPaperQuestion> {
  const normalizedQuestionId = questionId.trim();
  if (!normalizedQuestionId) throw new Error('Question id is required.');

  const database = openDatabase();
  let updatedQuestion: IndexedPaperQuestion;
  let outputDirectory: string | null = null;
  try {
    const row = queryQuestionById(database, normalizedQuestionId);
    if (!row) throw new Error('This indexed question no longer exists.');
    const normalizedText = stripDuplicatedQuestionLabel(text.trim(), String(row.label));
    if (!normalizedText) throw new Error('Question source cannot be empty.');

    database.exec('BEGIN');
    try {
      database.prepare('UPDATE questions SET text = ? WHERE id = ?').run(normalizedText, normalizedQuestionId);
      database.prepare(`
        INSERT INTO question_source_overrides (question_id, text, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(question_id) DO UPDATE SET
          text = excluded.text,
          updated_at = excluded.updated_at
      `).run(normalizedQuestionId, normalizedText, Date.now());
      const transcription = database.prepare('SELECT output_directory FROM transcriptions WHERE paper_id = ?')
        .get(String(row.paper_id)) as DatabaseQuestionRow | undefined;
      outputDirectory = transcription ? String(transcription.output_directory) : null;
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }

    updatedQuestion = indexedQuestionFromRow(database, queryQuestionById(database, normalizedQuestionId)!);
  } finally {
    database.close();
  }

  if (outputDirectory) {
    try {
      const questionsPath = path.join(outputDirectory, 'questions.json');
      const storedQuestions = JSON.parse(await fs.readFile(questionsPath, 'utf8')) as PaperQuestion[];
      const storedQuestion = storedQuestions.find((question) => question.id === normalizedQuestionId);
      if (storedQuestion) {
        storedQuestion.text = updatedQuestion.text;
        await fs.writeFile(questionsPath, `${JSON.stringify(storedQuestions, null, 2)}\n`, 'utf8');
      }
      const body = renderFigureTokens(updatedQuestion.text, updatedQuestion.assets, 'assets');
      await fs.writeFile(
        path.join(outputDirectory, 'sources', `${slugify(updatedQuestion.id)}.tex`),
        renderQuestionEnvironment(updatedQuestion, body, updatedQuestion.paperTitle),
        'utf8',
      );
    } catch {
      // SQLite and the manual override are the source of truth. Generated files
      // will be rebuilt from the saved override the next time this paper is indexed.
    }
  }

  return updatedQuestion;
}

export async function updateIndexedQuestionAsset(
  questionId: string,
  assetId: string | null,
  bytes: Uint8Array,
  originalName: string,
): Promise<IndexedPaperQuestion> {
  const normalizedQuestionId = questionId.trim();
  if (!normalizedQuestionId) throw new Error('Question id is required.');
  if (!bytes?.byteLength) throw new Error('Choose an image to upload.');
  if (bytes.byteLength > 25 * 1024 * 1024) throw new Error('Images must be smaller than 25 MB.');

  let normalizedImage: Buffer;
  try {
    normalizedImage = await sharp(Buffer.from(bytes), { limitInputPixels: 60_000_000 })
      .rotate()
      .flatten({ background: '#ffffff' })
      .png({ compressionLevel: 9 })
      .toBuffer();
  } catch {
    throw new Error('Workbench could not read this image. Upload a PNG, JPEG, WebP, TIFF, GIF, HEIC, or HEIF file.');
  }
  const metadata = await sharp(normalizedImage).metadata();
  if (!metadata.width || !metadata.height) throw new Error('The uploaded image has invalid dimensions.');

  const database = openDatabase();
  let updatedQuestion: IndexedPaperQuestion;
  let outputDirectory: string;
  let uploadedAsset: PaperQuestionAsset;
  try {
    const row = queryQuestionById(database, normalizedQuestionId);
    if (!row) throw new Error('This indexed question no longer exists.');
    const transcription = database.prepare('SELECT output_directory FROM transcriptions WHERE paper_id = ?')
      .get(String(row.paper_id)) as DatabaseQuestionRow | undefined;
    if (!transcription) throw new Error('This question no longer has a transcription directory.');
    outputDirectory = String(transcription.output_directory);

    const existingAsset = assetId
      ? database.prepare('SELECT * FROM assets WHERE id = ? AND question_id = ?').get(assetId, normalizedQuestionId) as DatabaseQuestionRow | undefined
      : undefined;
    if (assetId && !existingAsset) throw new Error('This figure no longer belongs to the selected question.');

    const resolvedAssetId = assetId || `${normalizedQuestionId}-manual-${randomUUID()}`;
    const sourceStem = slugify(path.basename(originalName || 'uploaded-figure', path.extname(originalName || '')));
    const fileName = `${slugify(String(row.label))}-${sourceStem}-${Date.now()}.png`;
    const assetsDirectory = path.join(outputDirectory, 'assets');
    const destination = path.join(assetsDirectory, fileName);
    await fs.mkdir(assetsDirectory, { recursive: true });
    await fs.writeFile(destination, normalizedImage);

    uploadedAsset = {
      id: resolvedAssetId,
      fileName,
      path: destination,
      description: String(existingAsset?.description ?? `Uploaded figure: ${originalName || fileName}`),
      width: metadata.width,
      height: metadata.height,
    };

    database.exec('BEGIN');
    try {
      if (existingAsset) {
        database.prepare(`
          UPDATE assets SET path = ?, description = ?, width = ?, height = ?
          WHERE id = ? AND question_id = ?
        `).run(destination, uploadedAsset.description, metadata.width, metadata.height, resolvedAssetId, normalizedQuestionId);
      } else {
        database.prepare(`
          INSERT INTO assets (id, paper_id, question_id, kind, path, description, width, height)
          VALUES (?, ?, ?, 'figure', ?, ?, ?, ?)
        `).run(resolvedAssetId, String(row.paper_id), normalizedQuestionId, destination, uploadedAsset.description, metadata.width, metadata.height);
        const effectiveQuestion = indexedQuestionFromRow(database, row);
        const marker = `[[FIGURE:${resolvedAssetId}]]`;
        const updatedText = effectiveQuestion.text.includes(marker)
          ? effectiveQuestion.text
          : `${effectiveQuestion.text.trimEnd()}\n\n${marker}`;
        database.prepare('UPDATE questions SET text = ? WHERE id = ?').run(updatedText, normalizedQuestionId);
        database.prepare(`
          INSERT INTO question_source_overrides (question_id, text, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(question_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at
        `).run(normalizedQuestionId, updatedText, Date.now());
      }
      database.prepare(`
        INSERT INTO question_asset_overrides (asset_id, question_id, path, description, width, height, deleted, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(asset_id) DO UPDATE SET
          path = excluded.path,
          description = excluded.description,
          width = excluded.width,
          height = excluded.height,
          deleted = 0,
          updated_at = excluded.updated_at
      `).run(resolvedAssetId, normalizedQuestionId, destination, uploadedAsset.description, metadata.width, metadata.height, Date.now());
      const assetCount = Number((database.prepare('SELECT COUNT(*) AS count FROM assets WHERE paper_id = ?')
        .get(String(row.paper_id)) as DatabaseQuestionRow).count ?? 0);
      database.prepare('UPDATE transcriptions SET asset_count = ? WHERE paper_id = ?').run(assetCount, String(row.paper_id));
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
    updatedQuestion = indexedQuestionFromRow(database, queryQuestionById(database, normalizedQuestionId)!);
  } finally {
    database.close();
  }

  try {
    const questionsPath = path.join(outputDirectory, 'questions.json');
    const storedQuestions = JSON.parse(await fs.readFile(questionsPath, 'utf8')) as PaperQuestion[];
    const storedQuestion = storedQuestions.find((question) => question.id === normalizedQuestionId);
    if (storedQuestion) {
      storedQuestion.text = updatedQuestion.text;
      storedQuestion.assets = updatedQuestion.assets;
      await fs.writeFile(questionsPath, `${JSON.stringify(storedQuestions, null, 2)}\n`, 'utf8');
    }
    const body = renderFigureTokens(updatedQuestion.text, updatedQuestion.assets, 'assets');
    await fs.writeFile(
      path.join(outputDirectory, 'sources', `${slugify(updatedQuestion.id)}.tex`),
      renderQuestionEnvironment(updatedQuestion, body, updatedQuestion.paperTitle),
      'utf8',
    );
  } catch {
    // SQLite and the persistent asset override remain the source of truth.
  }

  return updatedQuestion;
}

function removeFigureMarker(text: string, assetId: string) {
  const marker = `[[FIGURE:${assetId}]]`;
  return text
    .split(marker)
    .join('')
    .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n')
    .trim();
}

export async function deleteIndexedQuestionAsset(
  questionId: string,
  assetId: string,
): Promise<IndexedPaperQuestion> {
  const normalizedQuestionId = questionId.trim();
  const normalizedAssetId = assetId.trim();
  if (!normalizedQuestionId) throw new Error('Question id is required.');
  if (!normalizedAssetId) throw new Error('Figure id is required.');

  const database = openDatabase();
  let updatedQuestion: IndexedPaperQuestion;
  let outputDirectory: string;
  let deletedAssetPath: string;
  let assetStillReferenced = false;
  try {
    const row = queryQuestionById(database, normalizedQuestionId);
    if (!row) throw new Error('This indexed question no longer exists.');
    const transcription = database.prepare('SELECT output_directory FROM transcriptions WHERE paper_id = ?')
      .get(String(row.paper_id)) as DatabaseQuestionRow | undefined;
    if (!transcription) throw new Error('This question no longer has a transcription directory.');
    outputDirectory = String(transcription.output_directory);

    const existingAsset = database.prepare(`
      SELECT id, path, description, width, height
      FROM assets
      WHERE id = ? AND question_id = ? AND kind = 'figure'
    `).get(normalizedAssetId, normalizedQuestionId) as DatabaseQuestionRow | undefined;
    if (!existingAsset) throw new Error('This figure no longer belongs to the selected question.');
    deletedAssetPath = String(existingAsset.path);

    const effectiveQuestion = indexedQuestionFromRow(database, row);
    const updatedText = removeFigureMarker(effectiveQuestion.text, normalizedAssetId);

    database.exec('BEGIN');
    try {
      database.prepare('DELETE FROM assets WHERE id = ? AND question_id = ?')
        .run(normalizedAssetId, normalizedQuestionId);
      database.prepare('UPDATE questions SET text = ? WHERE id = ?').run(updatedText, normalizedQuestionId);
      database.prepare(`
        INSERT INTO question_source_overrides (question_id, text, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(question_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at
      `).run(normalizedQuestionId, updatedText, Date.now());
      database.prepare(`
        INSERT INTO question_asset_overrides (asset_id, question_id, path, description, width, height, deleted, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT(asset_id) DO UPDATE SET
          question_id = excluded.question_id,
          path = excluded.path,
          description = excluded.description,
          width = excluded.width,
          height = excluded.height,
          deleted = 1,
          updated_at = excluded.updated_at
      `).run(
        normalizedAssetId,
        normalizedQuestionId,
        deletedAssetPath,
        String(existingAsset.description ?? ''),
        Number(existingAsset.width ?? 0),
        Number(existingAsset.height ?? 0),
        Date.now(),
      );
      const assetCount = Number((database.prepare('SELECT COUNT(*) AS count FROM assets WHERE paper_id = ?')
        .get(String(row.paper_id)) as DatabaseQuestionRow).count ?? 0);
      database.prepare('UPDATE transcriptions SET asset_count = ? WHERE paper_id = ?').run(assetCount, String(row.paper_id));
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }

    assetStillReferenced = Number((database.prepare('SELECT COUNT(*) AS count FROM assets WHERE path = ?')
      .get(deletedAssetPath) as DatabaseQuestionRow).count ?? 0) > 0;
    updatedQuestion = indexedQuestionFromRow(database, queryQuestionById(database, normalizedQuestionId)!);
  } finally {
    database.close();
  }

  try {
    const questionsPath = path.join(outputDirectory, 'questions.json');
    const storedQuestions = JSON.parse(await fs.readFile(questionsPath, 'utf8')) as PaperQuestion[];
    const storedQuestion = storedQuestions.find((question) => question.id === normalizedQuestionId);
    if (storedQuestion) {
      storedQuestion.text = updatedQuestion.text;
      storedQuestion.assets = updatedQuestion.assets;
      await fs.writeFile(questionsPath, `${JSON.stringify(storedQuestions, null, 2)}\n`, 'utf8');
    }
    const body = renderFigureTokens(updatedQuestion.text, updatedQuestion.assets, 'assets');
    await fs.writeFile(
      path.join(outputDirectory, 'sources', `${slugify(updatedQuestion.id)}.tex`),
      renderQuestionEnvironment(updatedQuestion, body, updatedQuestion.paperTitle),
      'utf8',
    );
  } catch {
    // SQLite and the persistent deletion override remain the source of truth.
  }

  const assetRoot = path.resolve(outputDirectory, 'assets');
  const resolvedAssetPath = path.resolve(deletedAssetPath);
  const relativeAssetPath = path.relative(assetRoot, resolvedAssetPath);
  if (!assetStillReferenced && relativeAssetPath && !relativeAssetPath.startsWith('..') && !path.isAbsolute(relativeAssetPath)) {
    try {
      await shell.trashItem(resolvedAssetPath);
    } catch {
      // Logical deletion has succeeded. Leaving an unreferenced file behind is
      // safer than reporting the entire operation as failed at this point.
    }
  }

  return updatedQuestion;
}

export async function updateIndexedQuestionTopics(questionId: string, topics: string[]): Promise<IndexedPaperQuestion> {
  const normalizedQuestionId = questionId.trim();
  if (!normalizedQuestionId) throw new Error('Question id is required.');
  if (topics.length !== 1) throw new Error('Choose one topic for this question.');

  const database = openDatabase();
  let updatedQuestion: IndexedPaperQuestion;
  let outputDirectory: string | null = null;
  try {
    const row = queryQuestionById(database, normalizedQuestionId);
    if (!row) throw new Error('This indexed question no longer exists.');

    const coursePaper = String(row.course_paper);
    const allowedTopics = coursePaper === '1P4'
      ? questionDatabaseTopicPresets
        .filter((preset) => preset.paper === '1P4')
        .map((preset) => preset.label)
      : courseTopics[coursePaper] ?? [];
    const requestedTopic = topics[0].trim();
    const canonicalTopic = allowedTopics.find((candidate) => candidate.toLowerCase() === requestedTopic.toLowerCase());
    if (!canonicalTopic) throw new Error(`Choose a valid ${coursePaper} topic.`);

    const storedTopics = JSON.stringify([canonicalTopic]);
    database.exec('BEGIN');
    try {
      database.prepare('UPDATE questions SET topics_json = ? WHERE id = ?').run(storedTopics, normalizedQuestionId);
      database.prepare(`
        INSERT INTO question_topic_overrides (question_id, topics_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(question_id) DO UPDATE SET
          topics_json = excluded.topics_json,
          updated_at = excluded.updated_at
      `).run(normalizedQuestionId, storedTopics, Date.now());

      const paperId = String(row.paper_id);
      const paperTopics = (database.prepare('SELECT topics_json FROM questions WHERE paper_id = ?').all(paperId) as DatabaseQuestionRow[])
        .flatMap((questionRow) => JSON.parse(String(questionRow.topics_json)) as string[]);
      database.prepare('UPDATE transcriptions SET topics_json = ? WHERE paper_id = ?')
        .run(JSON.stringify([...new Set(paperTopics)]), paperId);

      const transcription = database.prepare('SELECT output_directory FROM transcriptions WHERE paper_id = ?')
        .get(paperId) as DatabaseQuestionRow | undefined;
      outputDirectory = transcription ? String(transcription.output_directory) : null;
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }

    updatedQuestion = indexedQuestionFromRow(database, queryQuestionById(database, normalizedQuestionId)!);
  } finally {
    database.close();
  }

  if (outputDirectory) {
    const questionsPath = path.join(outputDirectory, 'questions.json');
    try {
      const storedQuestions = JSON.parse(await fs.readFile(questionsPath, 'utf8')) as PaperQuestion[];
      const storedQuestion = storedQuestions.find((question) => question.id === normalizedQuestionId);
      if (storedQuestion) {
        storedQuestion.topics = [...updatedQuestion.topics];
        await fs.writeFile(questionsPath, `${JSON.stringify(storedQuestions, null, 2)}\n`, 'utf8');
      }
    } catch {
      // SQLite is the source of truth. A missing or stale generated JSON file
      // will be recreated from the saved override the next time this paper is indexed.
    }
  }

  return updatedQuestion;
}

async function findPaper(paperId: string) {
  const catalog = await readCatalogFile();
  const paper = catalog.papers.find((candidate) => candidate.id === paperId);
  if (!paper) throw new Error('Paper is not in the Part IA catalog.');
  return paper;
}

export async function readAcademicPaperPdf(relativePath: string) {
  return new Uint8Array(await fs.readFile(resolveArchivePath(relativePath)));
}

export async function openAcademicPaper(relativePath: string) {
  const result = await shell.openPath(resolveArchivePath(relativePath));
  if (result) throw new Error(result);
}

export async function revealAcademicPaperArchive() {
  await shell.openPath(archiveRoot());
}

export async function revealWorksheets() {
  await fs.mkdir(worksheetsRoot(), { recursive: true });
  await shell.openPath(worksheetsRoot());
}

export async function listWorksheets(): Promise<WorksheetRecord[]> {
  const worksheets = await readWorksheetIndex();
  const available: WorksheetRecord[] = [];
  for (const worksheet of worksheets) {
    try {
      const stats = await fs.stat(resolveWorksheetFile(worksheet.fileName));
      if (stats.isFile()) available.push({ ...worksheet, size: stats.size });
    } catch {
      // Files removed outside Workbench disappear from the local collection.
    }
  }
  return available.sort((left, right) => right.createdAt - left.createdAt);
}

export async function readWorksheetPdf(id: string) {
  const worksheet = (await readWorksheetIndex()).find((candidate) => candidate.id === id);
  if (!worksheet) throw new Error('This worksheet is no longer in the Papers workspace.');
  return new Uint8Array(await fs.readFile(resolveWorksheetFile(worksheet.fileName)));
}

export async function exportWorksheetPdf(
  data: Uint8Array,
  titleValue: string,
  categoryValue: string,
  sourceProject: string,
  sourceRoot?: string,
  sourceEntryFile?: string,
): Promise<WorksheetRecord> {
  const bytes = Buffer.from(data);
  if (bytes.length < 5 || bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('The compiled document is not a valid PDF. Compile it again before exporting.');
  }
  await fs.mkdir(worksheetsRoot(), { recursive: true });
  const title = safeWorksheetName(titleValue);
  if (!categoryValue.trim()) throw new Error('Choose a Part IA paper before exporting the worksheet.');
  const category = normalizeWorksheetCategory(categoryValue);
  const fileName = await availableWorksheetFileName(title);
  await fs.writeFile(path.join(worksheetsRoot(), fileName), bytes);
  const worksheet: WorksheetRecord = {
    id: randomUUID(),
    title,
    fileName,
    category,
    sourceProject: safeWorksheetName(sourceProject),
    sourceRoot: sourceRoot?.trim() ? path.resolve(sourceRoot) : undefined,
    sourceEntryFile: sourceEntryFile?.trim() || undefined,
    createdAt: Date.now(),
    size: bytes.length,
  };
  const worksheets = await readWorksheetIndex();
  await writeWorksheetIndex([worksheet, ...worksheets]);
  return worksheet;
}

export async function openWorksheet(id: string) {
  const worksheet = (await readWorksheetIndex()).find((candidate) => candidate.id === id);
  if (!worksheet) throw new Error('This worksheet is no longer in the Papers workspace.');
  const result = await shell.openPath(resolveWorksheetFile(worksheet.fileName));
  if (result) throw new Error(result);
}

export async function categorizeWorksheet(id: string, category: string): Promise<WorksheetRecord> {
  const normalizedCategory = normalizeWorksheetCategory(category);
  const worksheets = await readWorksheetIndex();
  const index = worksheets.findIndex((candidate) => candidate.id === id);
  if (index < 0) throw new Error('This worksheet is no longer in the Papers workspace.');
  worksheets[index] = { ...worksheets[index], category: normalizedCategory };
  await writeWorksheetIndex(worksheets);
  return worksheets[index];
}

export async function deleteWorksheet(id: string) {
  const worksheets = await readWorksheetIndex();
  const worksheet = worksheets.find((candidate) => candidate.id === id);
  if (!worksheet) return;
  await fs.rm(resolveWorksheetFile(worksheet.fileName), { force: true });
  await writeWorksheetIndex(worksheets.filter((candidate) => candidate.id !== id));
}

async function readOpenAIKey() {
  if (process.env.OPENAI_API_KEY?.trim()) return process.env.OPENAI_API_KEY.trim();
  try {
    const secrets = JSON.parse(await fs.readFile(secretPath(), 'utf8')) as { openai?: string };
    if (!secrets.openai || !safeStorage.isEncryptionAvailable()) return null;
    return safeStorage.decryptString(Buffer.from(secrets.openai, 'base64'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    return null;
  }
}

export async function getPaperAIStatus(): Promise<PaperAIStatus> {
  return {
    configured: Boolean(await readOpenAIKey()),
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    model: openAIModel,
  };
}

export async function setPaperOpenAIKey(apiKey: string): Promise<PaperAIStatus> {
  const normalized = apiKey.trim();
  if (!/^sk-[A-Za-z0-9_-]{20,}$/.test(normalized)) throw new Error('Enter a valid OpenAI API key.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('macOS secure storage is not available.');
  const encrypted = safeStorage.encryptString(normalized).toString('base64');
  await fs.mkdir(path.dirname(secretPath()), { recursive: true });
  await fs.writeFile(secretPath(), `${JSON.stringify({ openai: encrypted })}\n`, { mode: 0o600 });
  await fs.chmod(secretPath(), 0o600);
  return getPaperAIStatus();
}

export async function clearPaperOpenAIKey(): Promise<PaperAIStatus> {
  await fs.mkdir(path.dirname(secretPath()), { recursive: true });
  await fs.writeFile(secretPath(), '{}\n', { mode: 0o600 });
  return getPaperAIStatus();
}

async function findPopplerTool(name: 'pdftotext' | 'pdftoppm') {
  const home = app.getPath('home');
  const candidates = [
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
    `/usr/bin/${name}`,
    path.join(home, '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'native', 'poppler', 'poppler', 'bin', name),
    path.join(home, '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'native', 'poppler', 'bin', name),
  ];
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Try the next known installation path.
    }
  }
  return null;
}

function classifyTopics(text: string, fallback: string[]) {
  const normalized = text.toLowerCase();
  const matches = topicKeywords
    .filter(([, keywords]) => keywords.some((keyword) => normalized.includes(keyword)))
    .map(([topic]) => topic);
  return matches.length ? [...new Set(matches)] : fallback;
}

const syllabusStopWords = new Set([
  'about', 'after', 'analysis', 'applications', 'basic', 'between', 'different', 'engineering',
  'equation', 'equations', 'from', 'introduction', 'method', 'methods', 'process', 'processes',
  'properties', 'systems', 'their', 'theory', 'using', 'with',
]);

function classifySyllabusCodes(text: string, paper: PartIAPaperCode) {
  const normalized = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return syllabusTopicsForPaper(paper)
    .map((topic) => {
      const phrase = topic.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const terms = [...new Set(phrase.split(' ').filter((term) => term.length >= 4 && !syllabusStopWords.has(term)))];
      const matchedTerms = terms.filter((term) => normalized.includes(term)).length;
      const score = matchedTerms + (phrase.length > 6 && normalized.includes(phrase) ? 4 : 0);
      return { id: topic.id, score, matchedTerms };
    })
    .filter((candidate) => candidate.score >= 2 || candidate.matchedTerms >= 1 && candidate.score >= 1)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3)
    .map((candidate) => candidate.id);
}

function isMechanicalVibrationQuestion(text: string, syllabusCodes: string[]) {
  const vibrationCodeCount = syllabusCodes.filter((code) => code.startsWith('1P1-MV-')).length;
  if (vibrationCodeCount < 2) return false;
  return [
    /\bvibrat/i,
    /\bnatural frequenc/i,
    /\bresonan/i,
    /\bmode shapes?\b/i,
    /\b(?:damping|damped|dashpot|viscous)\b/i,
    /\bharmonic (?:motion|excitation|response)\b/i,
    /\boscillat[\s\S]{0,180}\b(?:spring|frequency|damp|dashpot)\b/i,
    /\b(?:spring|frequency|damp|dashpot)[\s\S]{0,180}\boscillat/i,
  ].some((pattern) => pattern.test(text));
}

function referencesRequiredFigure(text: string) {
  return /\b(?:figure|fig\.?)\s*\d+\s+(?:shows?|illustrates?|depicts?)\b/i.test(text)
    || /\b(?:shown|illustrated|depicted)\s+in\s+(?:figure|fig\.?)\s*\d+\b/i.test(text);
}

function normalizeMathDelimiters(value: string) {
  return value
    .replace(/```(?:latex|tex)?\s*/gi, '')
    .replace(/```/g, '')
    .replace(/\\\[([\s\S]*?)\\\]/g, (_match, body: string) => `$$${body.trim()}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_match, body: string) => `$${body.trim()}$`)
    .replace(/\\begin\{(?:equation\*?|displaymath)\}([\s\S]*?)\\end\{(?:equation\*?|displaymath)\}/g, (_match, body: string) => `$$${body.trim()}$$`)
    .replace(/\\begin\{align\*?\}([\s\S]*?)\\end\{align\*?\}/g, (_match, body: string) => `$$\\begin{aligned}${body.trim()}\\end{aligned}$$`)
    .trim();
}

function stripDuplicatedQuestionLabel(value: string, questionLabel: string) {
  const labelNumber = questionLabel.match(/\d+/)?.[0];
  if (!labelNumber) return value.trim();

  // The model sometimes transcribes the large margin number into both
  // questionLabel and the LaTeX body. Only remove an exact copy at the very
  // start of the block; numbers elsewhere remain untouched.
  const escapedNumber = labelNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const duplicatedPrefix = new RegExp(
    `^\\s*(?:(?:question|q)\\s*)?${escapedNumber}(?!\\d)(?=\\s|[.):;–—-]\\s)(?:[.):;–—-]\\s*)?\\s*`,
    'i',
  );
  const cleaned = value.replace(duplicatedPrefix, '');
  return cleaned
    .replace(/^\s*\\(?:quad|qquad)\b\s*/, '')
    .trim();
}

const localQuestionStart = /^\s{0,4}(\d{1,2})(?:(?:[ \t]{1,12}\((short|long)\)[ \t]{1,12})|[ \t]{1,3})(\S.*)$/i;
const localPageFurniture = [
  /^Version\s+[A-Z0-9/.-]+$/i,
  /^Page\s+\d+\s+of\s+\d+/i,
  /^IA\/P\d+\/\d+/i,
  /^\(?TURN OVER/i,
  /^\(?cont\.?\)?$/i,
];

function cleanExtractedPageLines(value: string) {
  return value
    .replace(/\f/g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .filter((line) => !localPageFurniture.some((pattern) => pattern.test(line.trim())));
}

function isAdministrativePage(value: string) {
  const normalized = value.toLowerCase();
  const signals = [
    'engineering tripos part ia',
    'answer all questions',
    'stationery requirements',
    'special requirements to be supplied',
    'candidate number not your name',
    'minutes reading time is allowed',
    'computing help',
    'suitable past tripos questions',
    'end of paper',
  ];
  return signals.filter((signal) => normalized.includes(signal)).length >= 1;
}

function containsLocalFallbackSignals(value: string) {
  const normalized = value.normalize('NFKC');
  const hasFigure = /\b(?:figure|fig\.?)\s*\d+\b/i.test(normalized);
  const hasMathLayout = /[=<>±×÷√∫∑∏∞≈≤≥∂∇]|[\u0370-\u03ff]|[\u2070-\u209f]|[\u{1D400}-\u{1D7FF}]/u.test(value);
  const hasLikelyVariableIndex = /\b[A-Za-z][0-9]\b/.test(normalized);
  const hasTableLikeSpacing = cleanExtractedPageLines(value)
    .filter((line) => line.trim().length > 0 && line.trim().length < 12)
    .length >= 5;
  return hasFigure || hasMathLayout || hasLikelyVariableIndex || hasTableLikeSpacing;
}

function escapeLocalLatexText(value: string) {
  const normalized = value
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u00a0/g, ' ');
  const replacements: Record<string, string> = {
    '\\': '\\textbackslash{}',
    '{': '\\{',
    '}': '\\}',
    '$': '\\$',
    '&': '\\&',
    '#': '\\#',
    '%': '\\%',
    '_': '\\_',
    '^': '\\textasciicircum{}',
    '~': '\\textasciitilde{}',
    '†': '\\textsuperscript{\\dagger}',
    '∗': '$\\ast$',
  };
  return [...normalized].map((character) => replacements[character] ?? character).join('');
}

function localLatexFromLines(lines: string[]) {
  const paragraphs: string[] = [];
  let current = '';
  const flush = () => {
    if (current.trim()) paragraphs.push(current.trim());
    current = '';
  };

  for (const sourceLine of lines) {
    const line = sourceLine.trim();
    if (!line) {
      flush();
      continue;
    }
    const part = line.match(/^\(([a-h])\)\s*(.*)$/i);
    if (part) {
      flush();
      const body = escapeLocalLatexText(part[2]).replace(/\s+\[(\d+)\]$/, ' \\hfill [$1]');
      current = `\\qpart{${part[1].toLowerCase()}}${body ? ` ${body}` : ''}`;
      continue;
    }

    const escaped = escapeLocalLatexText(line).replace(/\s+\[(\d+)\]$/, ' \\hfill [$1]');
    if (!current) {
      current = escaped;
    } else if (current.endsWith('-') && /^[a-z]/.test(escaped)) {
      current = `${current.slice(0, -1)}${escaped}`;
    } else {
      current = `${current} ${escaped}`;
    }
  }
  flush();
  return paragraphs.join('\n\n').trim();
}

function analyzePageDeterministically(
  pageText: string,
  paper: AcademicPaper,
  previousQuestionLabel: string | null,
): DeterministicPageAnalysis {
  const lines = cleanExtractedPageLines(pageText);
  const meaningfulText = lines.join('\n').trim();
  if (!meaningfulText) {
    return { analysis: { blocks: [] }, confident: false, reason: 'the PDF has no extractable text and may be scanned' };
  }

  const starts = lines.flatMap((line, index) => {
    const match = line.match(localQuestionStart);
    if (!match || /^(?:minutes?|hours?)\b/i.test(match[3])) return [];
    return [{ index, label: match[1], qualifier: match[2] ?? '', firstLine: match[3] }];
  });

  if (!starts.length && isAdministrativePage(meaningfulText)) {
    return { analysis: { blocks: [] }, confident: true, reason: 'administrative page' };
  }
  const fallbackReason = starts.length && isAdministrativePage(meaningfulText)
    ? 'question content is mixed with administrative text'
    : containsLocalFallbackSignals(meaningfulText)
      ? 'mathematics, a figure, or spatial layout was detected'
      : null;

  const blocks: PageBlock[] = [];
  const addBlock = (questionLabel: string, isContinuation: boolean, blockLines: string[]) => {
    const latex = localLatexFromLines(blockLines);
    if (latex.length < 24) return;
    blocks.push({
      questionLabel,
      isContinuation,
      latex,
      topics: classifyTopics(latex, paper.topics),
      syllabusCodes: classifySyllabusCodes(latex, paper.coursePaper),
      figures: [],
    });
  };

  if (starts.length) {
    const firstStart = starts[0];
    const prefix = lines.slice(0, firstStart.index);
    if (previousQuestionLabel && prefix.some((line) => line.trim())) {
      addBlock(previousQuestionLabel, true, prefix);
    }
    for (let index = 0; index < starts.length; index += 1) {
      const start = starts[index];
      const end = starts[index + 1]?.index ?? lines.length;
      const firstLine = start.qualifier ? `(${start.qualifier.toLowerCase()}) ${start.firstLine}` : start.firstLine;
      addBlock(start.label, false, [firstLine, ...lines.slice(start.index + 1, end)]);
    }
  } else if (previousQuestionLabel) {
    addBlock(previousQuestionLabel, true, lines);
  }

  if (!blocks.length) {
    return { analysis: { blocks: [] }, confident: false, reason: 'no reliable question boundary' };
  }
  if (fallbackReason) return { analysis: { blocks }, confident: false, reason: fallbackReason };
  return { analysis: { blocks }, confident: true, reason: 'plain text with reliable question boundaries' };
}

function applyDeterministicBoundaryHints(ai: PageTranscription, local: PageTranscription) {
  if (!ai.blocks.length || ai.blocks.length !== local.blocks.length) return ai;
  return {
    blocks: ai.blocks.map((block, index) => {
      const localBlock = local.blocks[index];
      return {
        ...block,
        questionLabel: localBlock.questionLabel || block.questionLabel,
        isContinuation: localBlock.isContinuation,
      };
    }),
  };
}

async function readExtractedPages(sourcePath: string) {
  try {
    return (await fs.readFile(sourcePath, 'utf8')).split('\f');
  } catch {
    return [];
  }
}

function slugify(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'question';
}

function extractResponseText(payload: unknown) {
  const response = payload as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  };
  if (response.output_text) return response.output_text;
  for (const item of response.output ?? []) {
    for (const content of item.content ?? []) {
      if (content.type === 'output_text' && content.text) return content.text;
    }
  }
  throw new Error('The transcription model returned no text.');
}

async function requestStructuredOpenAI<T>(
  apiKey: string,
  requestBody: string,
  pageNumber: number,
  operation: string,
): Promise<T> {
  for (let attempt = 1; attempt <= openAIMaxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), openAIRequestTimeoutMs);
    try {
      const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: requestBody,
        signal: controller.signal,
      });
      const responseText = await response.text();
      let payload: unknown;
      try {
        payload = JSON.parse(responseText);
      } catch {
        throw new Error(`OpenAI returned an unreadable response while ${operation} page ${pageNumber} (${response.status}).`);
      }
      if (response.ok) {
        const structuredText = extractResponseText(payload).replace(/^```json\s*|```$/g, '').trim();
        try {
          return JSON.parse(structuredText) as T;
        } catch {
          throw new Error(`OpenAI returned malformed JSON while ${operation} page ${pageNumber}.`);
        }
      }

      const message = (payload as { error?: { message?: string } }).error?.message;
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt === openAIMaxAttempts) {
        throw new Error(message || `OpenAI failed while ${operation} page ${pageNumber} (${response.status}).`);
      }
      const retryAfterSeconds = Number(response.headers.get('retry-after'));
      const delayMs = Number.isFinite(retryAfterSeconds)
        ? Math.min(15_000, Math.max(1_000, retryAfterSeconds * 1_000))
        : attempt * 2_000;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } catch (error) {
      const retryableNetworkError = error instanceof TypeError || (error instanceof Error && error.name === 'AbortError');
      if (!retryableNetworkError || attempt === openAIMaxAttempts) {
        if (error instanceof Error && error.name === 'AbortError') {
          throw new Error(`OpenAI timed out while ${operation} page ${pageNumber}.`);
        }
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 2_000));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error(`OpenAI failed while ${operation} page ${pageNumber}.`);
}

async function transcribePageWithOpenAI(
  apiKey: string,
  paper: AcademicPaper,
  pagePath: string,
  pageNumber: number,
  pageCount: number,
  localHint: PageTranscription,
): Promise<PageTranscription> {
  const image = (await fs.readFile(pagePath)).toString('base64');
  const allowedTopics = paper.topics.length ? paper.topics : courseTopics[paper.coursePaper] ?? [];
  const allowedSyllabusTopics = syllabusTopicsForPaper(paper.coursePaper);
  const syllabusCatalog = allowedSyllabusTopics.map((topic) => `${topic.id}: ${topic.title}`).join('\n');
  const detectedBoundaries = localHint.blocks.length
    ? localHint.blocks.map((block) => `${block.isContinuation ? 'continuation' : 'question'} ${block.questionLabel || '(unlabeled)'}`).join(', ')
    : 'none';
  const prompt = `Transcribe page ${pageNumber} of ${pageCount} from the Cambridge Engineering Part IA paper "${paper.title}" into precise LaTeX question content.

A deterministic layout pass detected these candidate boundaries: ${detectedBoundaries}. Treat them as strong layout hints, but correct them if the page image clearly disagrees.

Rules:
- Return only question content. Omit headers, footers, page numbers, examiner instructions, and administrative text.
- Put the top-level question identifier in questionLabel only (for example, "1" or "12"). Never repeat that number, "Q12", or "Question 12" at the start of latex.
- latex must begin with the content immediately after the top-level question number. Preserve qualifiers such as (short), (long), a dagger/asterisk, and all question-part labels; only the top-level number is excluded.
- Preserve every symbol, unit, subscript, superscript, matrix, fraction, vector, and question-part label.
- Use $...$ for inline mathematics and $$...$$ for display mathematics. Never use \\(...\\), \\[...\\], or Markdown math.
- Use \\qpart{a}, \\qpart{b}, and so on for question parts. Do not add a document preamble or question environment.
- Valid topic labels are: ${allowedTopics.join(', ')}. Choose only labels from this list.
- Also classify each question against the detailed official Part IA syllabus below. Return the one to three most specific matching syllabus IDs in syllabusCodes. Never invent an ID and do not select a broad section merely because it shares one generic word.

Detailed syllabus IDs for ${paper.coursePaper}:
${syllabusCatalog}

- Detect only semantically necessary figures, graphs, diagrams, or tables. Ignore logos, borders, decorative rules, and ordinary text.
- For every detected figure, put its exact marker [[FIGURE:marker]] in the LaTeX at the point where the figure belongs. Give a tight normalized bounding box in 0-1000 page coordinates, but include every label and axis needed to understand it.
- Scan the complete page from top to bottom for visual material and captions before returning. A captioned Figure/Fig. must never be omitted.
- If the page contains only a figure belonging to the previous question, return one continuation block whose LaTeX contains the figure marker. Do not return an empty blocks array for a figure-only continuation page.
- If a question continues from the previous page, set isContinuation to true and repeat its question label when visible; otherwise leave questionLabel empty.
- Before returning, check every block: its questionLabel must not also appear as the first token of latex.
- Return an empty blocks array only when the page contains neither question content nor a question figure.`;

  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['blocks'],
    properties: {
      blocks: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['questionLabel', 'isContinuation', 'latex', 'topics', 'syllabusCodes', 'figures'],
          properties: {
            questionLabel: {
              type: 'string',
              description: 'Top-level question identifier only, without descriptors such as (short). Empty only for an unlabeled continuation.',
            },
            isContinuation: { type: 'boolean' },
            latex: {
              type: 'string',
              description: 'Question body after the top-level question identifier. Must never begin by repeating questionLabel.',
            },
            topics: { type: 'array', items: { type: 'string', enum: allowedTopics } },
            syllabusCodes: {
              type: 'array',
              minItems: 0,
              maxItems: 3,
              items: { type: 'string', enum: allowedSyllabusTopics.map((topic) => topic.id) },
            },
            figures: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['marker', 'description', 'x', 'y', 'width', 'height'],
                properties: {
                  marker: { type: 'string' },
                  description: { type: 'string' },
                  x: { type: 'integer', minimum: 0, maximum: 1000 },
                  y: { type: 'integer', minimum: 0, maximum: 1000 },
                  width: { type: 'integer', minimum: 1, maximum: 1000 },
                  height: { type: 'integer', minimum: 1, maximum: 1000 },
                },
              },
            },
          },
        },
      },
    },
  };

  const requestBody = JSON.stringify({
    model: openAIModel,
    reasoning: { effort: 'medium' },
    input: [{
      role: 'user',
      content: [
        { type: 'input_text', text: prompt },
        { type: 'input_image', image_url: `data:image/png;base64,${image}`, detail: 'original' },
      ],
    }],
    text: {
      verbosity: 'low',
      format: { type: 'json_schema', name: 'paper_page', strict: true, schema },
    },
  });

  return requestStructuredOpenAI<PageTranscription>(apiKey, requestBody, pageNumber, 'transcribing');
}

async function auditPageFiguresWithOpenAI(
  apiKey: string,
  paper: AcademicPaper,
  pagePath: string,
  pageNumber: number,
  questionLabel: string,
): Promise<FigureAudit> {
  const image = (await fs.readFile(pagePath)).toString('base64');
  const prompt = `Audit page ${pageNumber} of Cambridge Engineering Part IA paper "${paper.title}" for a figure belonging to question ${questionLabel}.

Inspect the entire page visually, including figure-only continuation pages. Return every semantically necessary diagram, graph, plot, apparatus drawing, geometry drawing, or data table belonging to that question. Include the caption and every label or axis needed to understand it inside a tight 0-1000 normalized bounding box. Ignore ordinary prose, equations, page furniture, logos, and decorative rules. If no such visual exists, return an empty figures array.`;
  const figureProperties = {
    type: 'object',
    additionalProperties: false,
    required: ['marker', 'description', 'x', 'y', 'width', 'height'],
    properties: {
      marker: { type: 'string' },
      description: { type: 'string' },
      x: { type: 'integer', minimum: 0, maximum: 1000 },
      y: { type: 'integer', minimum: 0, maximum: 1000 },
      width: { type: 'integer', minimum: 1, maximum: 1000 },
      height: { type: 'integer', minimum: 1, maximum: 1000 },
    },
  };
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['figures'],
    properties: { figures: { type: 'array', items: figureProperties } },
  };
  const requestBody = JSON.stringify({
    model: openAIModel,
    reasoning: { effort: 'medium' },
    input: [{
      role: 'user',
      content: [
        { type: 'input_text', text: prompt },
        { type: 'input_image', image_url: `data:image/png;base64,${image}`, detail: 'original' },
      ],
    }],
    text: {
      verbosity: 'low',
      format: { type: 'json_schema', name: 'paper_figure_audit', strict: true, schema },
    },
  });
  return requestStructuredOpenAI<FigureAudit>(apiKey, requestBody, pageNumber, 'auditing figures on');
}

function isPageTranscription(value: unknown): value is PageTranscription {
  if (!value || typeof value !== 'object') return false;
  const blocks = (value as { blocks?: unknown }).blocks;
  return Array.isArray(blocks) && blocks.every((block) => {
    if (!block || typeof block !== 'object') return false;
    const candidate = block as Partial<PageBlock>;
    return typeof candidate.questionLabel === 'string'
      && typeof candidate.isContinuation === 'boolean'
      && typeof candidate.latex === 'string'
      && Array.isArray(candidate.topics)
      && Array.isArray(candidate.syllabusCodes)
      && Array.isArray(candidate.figures);
  });
}

async function readCachedPageAnalysis(
  cachePath: string,
  paperId: string,
  pageNumber: number,
): Promise<{ analysis: PageTranscription; source: PageAnalysisSource } | null> {
  try {
    const cached = JSON.parse(await fs.readFile(cachePath, 'utf8')) as PageAnalysisCache;
    if (cached.schemaVersion !== pageAnalysisSchemaVersion
      || cached.model !== openAIModel
      || cached.paperId !== paperId
      || cached.pageNumber !== pageNumber
      || !isPageTranscription(cached.analysis)) return null;
    return { analysis: cached.analysis, source: cached.source ?? 'ai' };
  } catch {
    return null;
  }
}

async function writeCachedPageAnalysis(
  cachePath: string,
  paperId: string,
  pageNumber: number,
  analysis: PageTranscription,
  source: PageAnalysisSource,
) {
  const cache: PageAnalysisCache = {
    schemaVersion: pageAnalysisSchemaVersion,
    model: openAIModel,
    paperId,
    pageNumber,
    source,
    analysis,
  };
  await fs.writeFile(cachePath, `${JSON.stringify(cache, null, 2)}\n`, 'utf8');
}

async function cropFigure(
  pagePath: string,
  figure: PageFigure,
  assetsDirectory: string,
  assetId: string,
  fileName: string,
): Promise<PaperQuestionAsset> {
  const metadata = await sharp(pagePath).metadata();
  if (!metadata.width || !metadata.height) throw new Error('Could not read a rendered paper page.');
  const pageWidth = metadata.width;
  const pageHeight = metadata.height;
  const paddingX = Math.round(pageWidth * 0.008);
  const paddingY = Math.round(pageHeight * 0.008);
  const normalizedLeft = Math.max(0, Math.min(999, figure.x));
  const normalizedTop = Math.max(0, Math.min(999, figure.y));
  const normalizedRight = Math.max(normalizedLeft + 1, Math.min(1000, figure.x + figure.width));
  const normalizedBottom = Math.max(normalizedTop + 1, Math.min(1000, figure.y + figure.height));
  const left = Math.max(0, Math.min(pageWidth - 1, Math.floor((normalizedLeft / 1000) * pageWidth) - paddingX));
  const top = Math.max(0, Math.min(pageHeight - 1, Math.floor((normalizedTop / 1000) * pageHeight) - paddingY));
  const right = Math.max(left + 1, Math.min(pageWidth, Math.ceil((normalizedRight / 1000) * pageWidth) + paddingX));
  const bottom = Math.max(top + 1, Math.min(pageHeight, Math.ceil((normalizedBottom / 1000) * pageHeight) + paddingY));
  if (right - left < 16 || bottom - top < 16) throw new Error('A detected figure region was too small to crop.');

  const destination = path.join(assetsDirectory, fileName);
  await sharp(pagePath)
    .extract({ left, top, width: right - left, height: bottom - top })
    .extend({ top: 18, right: 18, bottom: 18, left: 18, background: '#ffffff' })
    .png({ compressionLevel: 9 })
    .toFile(destination);
  const cropped = await sharp(destination).metadata();
  return {
    id: assetId,
    fileName,
    path: destination,
    description: figure.description,
    width: cropped.width ?? 0,
    height: cropped.height ?? 0,
  };
}

function renderFigureTokens(text: string, assets: PaperQuestionAsset[], assetPrefix: string) {
  return text.replace(/\[\[FIGURE:([^\]]+)\]\]/g, (_match, assetId: string) => {
    const asset = assets.find((candidate) => candidate.id === assetId);
    if (!asset) return `% Missing detected figure: ${assetId}`;
    const includePath = path.posix.join(assetPrefix, asset.fileName);
    return `\\begin{center}\n\\includegraphics[width=0.4\\linewidth]{${includePath}}\n\\end{center}`;
  });
}

function renderQuestionEnvironment(question: PaperQuestion, body: string, sourceTitle: string) {
  const topics = question.topics.join(', ');
  const syllabus = question.syllabusCodes.length ? `\n% Syllabus: ${question.syllabusCodes.join(', ')}` : '';
  return `% Source: ${sourceTitle}${syllabus}\n\\begin{workbenchquestion}{${question.label}}{${topics}}\n${body}\n\\end{workbenchquestion}\n`;
}

async function renderPaperPages(pdfPath: string, pagesDirectory: string) {
  const pdftoppm = await findPopplerTool('pdftoppm');
  if (!pdftoppm) throw new Error('Workbench needs Poppler (pdftoppm) to render high-resolution paper pages.');
  await fs.mkdir(pagesDirectory, { recursive: true });
  await execFileAsync(pdftoppm, ['-png', '-r', '260', pdfPath, path.join(pagesDirectory, 'page')], {
    timeout: 300_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  return (await fs.readdir(pagesDirectory))
    .filter((name) => /^page-\d+\.png$/i.test(name))
    .sort((left, right) => Number(left.match(/\d+/)?.[0]) - Number(right.match(/\d+/)?.[0]))
    .map((name) => path.join(pagesDirectory, name));
}

export async function transcribeAcademicPaper(
  paperId: string,
  onProgress?: (progress: PaperIndexProgress) => void,
): Promise<PaperTranscription> {
  onProgress?.({ paperId, stage: 'preparing', completedPages: 0, totalPages: 0 });
  const apiKey = await readOpenAIKey();
  const paper = await findPaper(paperId);
  const permittedSyllabusCodes = new Set(syllabusTopicsForPaper(paper.coursePaper).map((topic) => topic.id));
  const permittedIndexTopics = new Set(indexTopicsForPaper(paper.coursePaper, paper.topics));
  const pdfPath = resolveArchivePath(paper.relativePath);
  const outputDirectory = path.join(archiveRoot(), 'Transcriptions', paper.id);
  const pagesDirectory = path.join(outputDirectory, 'page-renders');
  const analysisDirectory = path.join(outputDirectory, 'page-analysis');
  const assetsDirectory = path.join(outputDirectory, 'assets');
  const questionDirectory = path.join(outputDirectory, 'sources');
  await fs.mkdir(analysisDirectory, { recursive: true });
  await fs.mkdir(assetsDirectory, { recursive: true });
  await fs.mkdir(questionDirectory, { recursive: true });

  const sourcePath = path.join(outputDirectory, 'source.txt');
  const pdftotext = await findPopplerTool('pdftotext');
  if (pdftotext) {
    await execFileAsync(pdftotext, ['-layout', pdfPath, sourcePath], {
      timeout: 120_000,
      maxBuffer: 8 * 1024 * 1024,
    });
  }

  const pages = await renderPaperPages(pdfPath, pagesDirectory);
  if (!pages.length) throw new Error('The paper could not be rendered into pages.');
  const extractedPages = pdftotext ? await readExtractedPages(sourcePath) : [];
  onProgress?.({ paperId, stage: 'analyzing', completedPages: 0, totalPages: pages.length });

  const questions: PaperQuestion[] = [];
  const questionByLabel = new Map<string, PaperQuestion>();
  const questionPageNumbers = new Map<string, Set<number>>();
  const pageAnalyses: PageTranscription[] = [];
  const pageSources: PageAnalysisSource[] = [];
  const cachePaths: string[] = [];
  let localPageCount = 0;
  let aiPageCount = 0;
  let lastQuestion: PaperQuestion | null = null;

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const pageNumber = pageIndex + 1;
    const cachePath = path.join(analysisDirectory, `page-${pageNumber}.json`);
    const local = analyzePageDeterministically(extractedPages[pageIndex] ?? '', paper, lastQuestion?.label ?? null);
    const cached = await readCachedPageAnalysis(cachePath, paper.id, pageNumber);
    let page: PageTranscription;
    let pageSource: PageAnalysisSource;
    if (cached) {
      page = cached.source === 'ai'
        ? applyDeterministicBoundaryHints(cached.analysis, local.analysis)
        : cached.analysis;
      pageSource = cached.source;
    } else {
      if (local.confident) {
        page = local.analysis;
        pageSource = 'local';
      } else {
        if (!apiKey) {
          throw new Error(`Page ${pageNumber} needs AI fallback because ${local.reason}. Add an API key in AI fallback settings, then index again.`);
        }
        const aiPage = await transcribePageWithOpenAI(
          apiKey,
          paper,
          pages[pageIndex],
          pageNumber,
          pages.length,
          local.analysis,
        );
        page = applyDeterministicBoundaryHints(aiPage, local.analysis);
        pageSource = 'ai';
      }
      await writeCachedPageAnalysis(cachePath, paper.id, pageNumber, page, pageSource);
    }
    if (pageSource === 'local') localPageCount += 1;
    else aiPageCount += 1;
    pageAnalyses[pageIndex] = page;
    pageSources[pageIndex] = pageSource;
    cachePaths[pageIndex] = cachePath;
    for (const block of page.blocks) {
      const normalizedLabel = block.questionLabel.trim();
      const lookupLabel = normalizedLabel.toLowerCase();
      let question = lookupLabel ? questionByLabel.get(lookupLabel) : undefined;
      if (!question && block.isContinuation) question = lastQuestion ?? undefined;
      if (!question) {
        const order = questions.length + 1;
        const label = normalizedLabel || `Question ${order}`;
        question = {
          id: `${paper.id}-${slugify(label)}-${order}`,
          label,
          order,
          text: '',
          topics: [],
          syllabusCodes: [],
          assets: [],
        };
        questions.push(question);
        questionByLabel.set(label.toLowerCase(), question);
      }
      const pagesForQuestion = questionPageNumbers.get(question.id) ?? new Set<number>();
      pagesForQuestion.add(pageNumber);
      questionPageNumbers.set(question.id, pagesForQuestion);

      let latex = stripDuplicatedQuestionLabel(normalizeMathDelimiters(block.latex), question.label);
      for (let figureIndex = 0; figureIndex < block.figures.length; figureIndex += 1) {
        const figure = block.figures[figureIndex];
        const assetId = `${question.id}-p${pageIndex + 1}-f${figureIndex + 1}`;
        const fileName = `${slugify(question.label)}-p${pageIndex + 1}-figure-${figureIndex + 1}.png`;
        let asset: PaperQuestionAsset;
        try {
          asset = await cropFigure(pages[pageIndex], figure, assetsDirectory, assetId, fileName);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          throw new Error(`Could not crop figure ${figureIndex + 1} on page ${pageNumber}: ${reason}`);
        }
        question.assets.push(asset);
        const marker = `[[FIGURE:${figure.marker}]]`;
        latex = latex.includes(marker) ? latex.split(marker).join(`[[FIGURE:${assetId}]]`) : `${latex}\n\n[[FIGURE:${assetId}]]`;
      }
      question.text = [question.text, latex].filter(Boolean).join('\n\n');
      const permittedTopics = block.topics.filter((topic) => permittedIndexTopics.has(topic));
      question.topics = [...new Set([...question.topics, ...permittedTopics])];
      const detailedCodes = block.syllabusCodes.filter((code) => permittedSyllabusCodes.has(code));
      question.syllabusCodes = [...new Set([...question.syllabusCodes, ...detailedCodes])].slice(0, 3);
      lastQuestion = question;
    }
    onProgress?.({ paperId, stage: 'analyzing', completedPages: pageNumber, totalPages: pages.length });
  }

  if (!questions.length) throw new Error('No questions were detected in this paper.');
  onProgress?.({ paperId, stage: 'finalizing', completedPages: pages.length, totalPages: pages.length });
  for (const question of questions) {
    if (question.assets.length || !referencesRequiredFigure(question.text)) continue;
    if (!apiKey) continue;
    const knownPages = [...(questionPageNumbers.get(question.id) ?? [])].sort((left, right) => left - right);
    if (!knownPages.length) continue;
    const lastKnownPage = knownPages.at(-1) ?? knownPages[0];
    const candidatePages = [...new Set([...knownPages, Math.min(pages.length, lastKnownPage + 1)])];
    for (const candidatePage of candidatePages) {
      const audit = await auditPageFiguresWithOpenAI(
        apiKey,
        paper,
        pages[candidatePage - 1],
        candidatePage,
        question.label,
      );
      if (!audit.figures.length) continue;

      const cachedBlock: PageBlock = {
        questionLabel: question.label,
        isContinuation: true,
        latex: audit.figures.map((figure) => `[[FIGURE:${figure.marker}]]`).join('\n\n'),
        topics: question.topics,
        syllabusCodes: question.syllabusCodes,
        figures: audit.figures,
      };
      pageAnalyses[candidatePage - 1].blocks.push(cachedBlock);
      if (pageSources[candidatePage - 1] === 'local') {
        pageSources[candidatePage - 1] = 'ai';
        localPageCount -= 1;
        aiPageCount += 1;
      }
      await writeCachedPageAnalysis(
        cachePaths[candidatePage - 1],
        paper.id,
        candidatePage,
        pageAnalyses[candidatePage - 1],
        pageSources[candidatePage - 1] ?? 'ai',
      );

      const markers: string[] = [];
      for (let figureIndex = 0; figureIndex < audit.figures.length; figureIndex += 1) {
        const figure = audit.figures[figureIndex];
        const assetId = `${question.id}-p${candidatePage}-f${figureIndex + 1}`;
        const fileName = `${slugify(question.label)}-p${candidatePage}-figure-${figureIndex + 1}.png`;
        const asset = await cropFigure(pages[candidatePage - 1], figure, assetsDirectory, assetId, fileName);
        question.assets.push(asset);
        markers.push(`[[FIGURE:${assetId}]]`);
      }
      question.text = [question.text, ...markers].filter(Boolean).join('\n\n');
      break;
    }
  }
  applyStoredQuestionSourceOverrides(questions);
  applyStoredQuestionAssetOverrides(questions);
  for (const question of questions) {
    question.text = stripDuplicatedQuestionLabel(normalizeMathDelimiters(question.text), question.label);
    if (!question.topics.length) question.topics = classifyTopics(question.text, paper.topics);
    if (!question.syllabusCodes.length) question.syllabusCodes = classifySyllabusCodes(question.text, paper.coursePaper);
    if (paper.coursePaper === '1P1' && isMechanicalVibrationQuestion(question.text, question.syllabusCodes)) {
      question.topics = ['Mechanical Vibrations'];
    }
    if (paper.coursePaper === '1P4') {
      const dominantTopic = dominantPartIa1P4Topic(question.text, question.syllabusCodes, question.topics);
      if (dominantTopic && dominantTopic !== 'Mathematics') question.topics = [dominantTopic];
    }
  }
  applyStoredQuestionTopicOverrides(questions);

  await fs.writeFile(
    path.join(outputDirectory, 'workbench-questions.tex'),
    `% Minimal Workbench question helpers\n\\usepackage{amsmath}\n\\usepackage{graphicx}\n\\newenvironment{workbenchquestion}[2]{\\par\\medskip\\noindent\\textbf{#1}\\hfill{\\small #2}\\par\\smallskip}{\\par\\medskip}\n\\newcommand{\\qpart}[1]{\\par\\addvspace{0.7\\baselineskip}\\noindent\\textbf{(#1)}\\enspace}\n`,
    'utf8',
  );
  const questionInputs: string[] = [];
  for (const question of questions) {
    const relativeSource = path.posix.join('sources', `${slugify(question.id)}.tex`);
    const body = renderFigureTokens(question.text, question.assets, 'assets');
    await fs.writeFile(path.join(outputDirectory, relativeSource), renderQuestionEnvironment(question, body, paper.title), 'utf8');
    questionInputs.push(`\\input{${relativeSource}}\n\\newpage`);
  }
  const texPath = path.join(outputDirectory, 'questions.tex');
  await fs.writeFile(texPath, `% Workbench transcription of ${paper.title}\n${questionInputs.join('\n')}\n`, 'utf8');
  await fs.writeFile(path.join(outputDirectory, 'questions.json'), `${JSON.stringify(questions, null, 2)}\n`, 'utf8');

  const topics = [...new Set(questions.flatMap((question) => question.topics))];
  const assets = questions.flatMap((question) => question.assets);
  const completedAt = Date.now();
  const database = openDatabase();
  database.exec('BEGIN');
  try {
    database.prepare(`
      INSERT INTO transcriptions (paper_id, output_directory, tex_path, question_count, asset_count, topics_json, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(paper_id) DO UPDATE SET
        output_directory = excluded.output_directory,
        tex_path = excluded.tex_path,
        question_count = excluded.question_count,
        asset_count = excluded.asset_count,
        topics_json = excluded.topics_json,
        completed_at = excluded.completed_at
    `).run(paper.id, outputDirectory, texPath, questions.length, assets.length, JSON.stringify(topics), completedAt);
    database.prepare('DELETE FROM assets WHERE paper_id = ?').run(paper.id);
    database.prepare('DELETE FROM questions WHERE paper_id = ?').run(paper.id);
    const insertQuestion = database.prepare(
      'INSERT INTO questions (id, paper_id, label, sort_order, text, topics_json, syllabus_codes_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const insertAsset = database.prepare(`
      INSERT INTO assets (id, paper_id, question_id, kind, path, description, width, height)
      VALUES (?, ?, ?, 'figure', ?, ?, ?, ?)
    `);
    for (const question of questions) {
      insertQuestion.run(
        question.id,
        paper.id,
        question.label,
        question.order,
        question.text,
        JSON.stringify(question.topics),
        JSON.stringify(question.syllabusCodes),
      );
      for (const asset of question.assets) {
        insertAsset.run(asset.id, paper.id, question.id, asset.path, asset.description, asset.width, asset.height);
      }
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    database.close();
    throw error;
  }
  database.close();

  onProgress?.({ paperId, stage: 'complete', completedPages: pages.length, totalPages: pages.length });

  return {
    paperId: paper.id,
    outputDirectory,
    texPath,
    questionCount: questions.length,
    assetCount: assets.length,
    localPageCount,
    aiPageCount,
    topics,
    questions,
    completedAt,
  };
}

function queryQuestionById(database: DatabaseSync, questionId: string) {
  return database.prepare(`
    SELECT questions.*, papers.title, papers.course_paper, papers.kind, papers.year
    FROM questions INNER JOIN papers ON papers.id = questions.paper_id
    WHERE questions.id = ?
  `).get(questionId) as DatabaseQuestionRow | undefined;
}

function selectedQuestions(database: DatabaseSync, selection: PaperSelectionItem[]) {
  const output: IndexedPaperQuestion[] = [];
  const seen = new Set<string>();
  for (const item of selection) {
    const rows = item.kind === 'paper'
      ? database.prepare(`
          SELECT questions.*, papers.title, papers.course_paper, papers.kind, papers.year
          FROM questions INNER JOIN papers ON papers.id = questions.paper_id
          WHERE questions.paper_id = ? ORDER BY questions.sort_order ASC
        `).all(item.id) as DatabaseQuestionRow[]
      : [queryQuestionById(database, item.id)].filter((row): row is DatabaseQuestionRow => Boolean(row));
    if (!rows.length && item.kind === 'paper') throw new Error('Transcribe selected papers before exporting them to Studio.');
    if (!rows.length && item.kind === 'question') throw new Error('A selected question is no longer in the database.');
    for (const row of rows) {
      const id = String(row.id);
      if (seen.has(id)) continue;
      seen.add(id);
      output.push(indexedQuestionFromRow(database, row));
    }
  }
  return output;
}

const questionPreamble = `% Generated by Workbench. Keep this file minimal and project-local.
\\usepackage{amsmath}
\\usepackage{graphicx}
% Legacy environment retained for question files exported by older Workbench versions.
\\newenvironment{workbenchquestion}[2]{%
  \\par\\medskip\\noindent\\textbf{#1}\\hfill{\\small #2}\\par\\smallskip
}{\\par\\medskip}
\\newcounter{workbenchquestionnumber}
\\newcommand{\\workbenchquestionnumber}{%
  \\refstepcounter{workbenchquestionnumber}\\textbf{Question \\theworkbenchquestionnumber}%
}
\\newcommand{\\workbenchsourcecode}[1]{{\\small\\texttt{#1}}}
\\newcommand{\\workbenchtopictag}[1]{\\fbox{\\footnotesize\\sffamily #1}}
\\newenvironment{workbenchexportedquestion}[3]{%
  \\par\\medskip
  \\def\\workbenchshownheader{0}%
  \\ifnum#1=1\\noindent\\workbenchquestionnumber\\def\\workbenchshownheader{1}\\fi
  \\if\\relax\\detokenize{#2}\\relax\\else
    \\ifnum\\workbenchshownheader=1\\hfill\\else\\noindent\\fi
    \\workbenchsourcecode{#2}\\def\\workbenchshownheader{1}%
  \\fi
  \\ifnum\\workbenchshownheader=1\\par\\smallskip\\fi
  \\if\\relax\\detokenize{#3}\\relax\\else
    \\noindent\\workbenchtopictag{#3}\\par\\smallskip
  \\fi
}{\\par\\medskip}
\\newcommand{\\qpart}[1]{\\par\\addvspace{0.7\\baselineskip}\\noindent\\textbf{(#1)}\\enspace}
`;

const defaultPaperExportOptions: PaperExportOptions = {
  showTopicTag: false,
  showSourceCode: false,
  autoNumberQuestions: true,
};

function renderExportQuestionEnvironment(
  question: IndexedPaperQuestion,
  body: string,
  options: PaperExportOptions,
) {
  const originalNumber = question.label.match(/\d+/)?.[0] ?? String(question.order);
  const sourceCode = options.showSourceCode
    ? [question.coursePaper, question.year ? String(question.year) : '', `Q${originalNumber}`].filter(Boolean).join(' / ')
    : '';
  const topicTag = options.showTopicTag ? question.topics[0] ?? '' : '';
  const syllabus = question.syllabusCodes.length ? `\n% Syllabus: ${question.syllabusCodes.join(', ')}` : '';
  return `% Source: ${question.paperTitle} / Q${originalNumber}${syllabus}\n\\begin{workbenchexportedquestion}{${options.autoNumberQuestions ? '1' : '0'}}{${escapeLocalLatexText(sourceCode)}}{${escapeLocalLatexText(topicTag)}}\n${body}\n\\end{workbenchexportedquestion}\n`;
}

function updateMainDocument(contents: string, inputs: string[]) {
  const preambleBlock = `% WORKBENCH:QUESTION-PREAMBLE:START
\\input{preamble/workbench-questions.tex}
% WORKBENCH:QUESTION-PREAMBLE:END`;
  const preamblePattern = /% WORKBENCH:QUESTION-PREAMBLE:START[\s\S]*?% WORKBENCH:QUESTION-PREAMBLE:END/;
  const questionsPattern = /% WORKBENCH:QUESTIONS:START[\s\S]*?% WORKBENCH:QUESTIONS:END/;
  let updated = contents;
  if (preamblePattern.test(updated)) {
    updated = updated.replace(preamblePattern, preambleBlock);
  } else if (updated.includes('\\begin{document}')) {
    updated = updated.replace('\\begin{document}', `${preambleBlock}\n\n\\begin{document}`);
  } else {
    throw new Error('main.tex needs a \\begin{document} line before Workbench can add the question preamble.');
  }
  const existingQuestionsBlock = updated.match(questionsPattern)?.[0] ?? '';
  const existingInputs = [...existingQuestionsBlock.matchAll(/\\input\{([^}]+)\}/g)].map((match) => match[1]);
  const mergedInputs = [...new Set([...existingInputs, ...inputs])];
  const questionsBlock = `% WORKBENCH:QUESTIONS:START
${mergedInputs.map((input) => `\\input{${input}}\n\\newpage`).join('\n')}
% WORKBENCH:QUESTIONS:END`;
  if (existingQuestionsBlock) {
    updated = updated.replace(questionsPattern, questionsBlock);
  } else if (updated.includes('\\end{document}')) {
    updated = updated.replace('\\end{document}', `${questionsBlock}\n\n\\end{document}`);
  } else {
    throw new Error('main.tex needs an \\end{document} line before Workbench can insert questions.');
  }
  return updated;
}

export async function exportAcademicPaperSelection(
  selection: PaperSelectionItem[],
  requestedOptions: PaperExportOptions = defaultPaperExportOptions,
): Promise<PaperExportResult> {
  if (!selection.length) throw new Error('Select at least one paper or question to export.');
  const options: PaperExportOptions = {
    showTopicTag: Boolean(requestedOptions?.showTopicTag),
    showSourceCode: Boolean(requestedOptions?.showSourceCode),
    autoNumberQuestions: requestedOptions?.autoNumberQuestions !== false,
  };
  const projectRoot = getActiveLatexProjectRoot();
  const database = openDatabase();
  let questions: IndexedPaperQuestion[];
  try {
    questions = selectedQuestions(database, selection);
  } finally {
    database.close();
  }
  if (!questions.length) throw new Error('The current selection contains no indexed questions.');

  const sourcesRoot = path.join(projectRoot, 'sources');
  const preambleDirectory = path.join(projectRoot, 'preamble');
  await fs.mkdir(sourcesRoot, { recursive: true });
  await fs.mkdir(preambleDirectory, { recursive: true });
  await fs.writeFile(path.join(preambleDirectory, 'workbench-questions.tex'), questionPreamble, 'utf8');

  const inputs: string[] = [];
  for (const question of questions) {
    const topic = question.topics[0] || question.coursePaper;
    const topicDirectoryName = slugify(topic);
    const topicDirectory = path.join(sourcesRoot, topicDirectoryName);
    // Asset filenames are intentionally only descriptive within one indexed
    // question (for example, many years have a `7-p9-figure-1.png`). Keep each
    // question in its own namespace so batch exports cannot overwrite figures
    // copied earlier in the same topic.
    const questionAssetDirectoryName = slugify(question.id);
    const assetDirectory = path.join(topicDirectory, 'assets', questionAssetDirectoryName);
    await fs.mkdir(assetDirectory, { recursive: true });
    for (const asset of question.assets) {
      await fs.copyFile(asset.path, path.join(assetDirectory, asset.fileName));
    }
    const questionFileName = `${slugify(question.id)}.tex`;
    const relativeQuestionPath = path.posix.join('sources', topicDirectoryName, questionFileName);
    const relativeAssetPrefix = path.posix.join('sources', topicDirectoryName, 'assets', questionAssetDirectoryName);
    const body = renderFigureTokens(question.text, question.assets, relativeAssetPrefix);
    await fs.writeFile(
      path.join(topicDirectory, questionFileName),
      renderExportQuestionEnvironment(question, body, options),
      'utf8',
    );
    inputs.push(relativeQuestionPath);
  }

  const mainPath = path.join(projectRoot, 'main.tex');
  const mainContents = await fs.readFile(mainPath, 'utf8');
  await fs.writeFile(mainPath, updateMainDocument(mainContents, inputs), 'utf8');
  return {
    relativePath: 'main.tex',
    paperCount: new Set(questions.map((question) => question.paperId)).size,
    questionCount: questions.length,
  };
}

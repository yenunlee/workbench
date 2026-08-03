import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Database,
  FileOutput,
  FolderPlus,
  FolderOpen,
  Grid2X2,
  ImagePlus,
  KeyRound,
  Layers3,
  List,
  ListOrdered,
  LoaderCircle,
  Eye,
  Search,
  ShieldCheck,
  Sparkles,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import {
  Fragment,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AcademicPaper,
  IndexedPaperQuestion,
  PaperAIStatus,
  PaperCatalog,
  PaperExportOptions,
  PaperIndexProgress,
  PaperKind,
  PaperSelectionItem,
} from '../../shared/latex-types';
import {
  dominantPartIa1P4Topic,
  questionDatabaseTopicPresets,
  syllabusTopicLookup,
  type PartIAPaperCode,
  type QuestionDatabaseTopicPreset,
} from '../../shared/part-ia-syllabus';
import { useLatexWorkspace } from '../latex/LatexWorkspaceContext';
import { PdfPreview } from '../latex/PdfPreview';
import { PaperThumbnail } from './PaperThumbnail';

type ViewMode = 'preview' | 'list';
type IndexJobItem = {
  paperId: string;
  title: string;
  status: 'running' | 'complete' | 'error';
  progress: PaperIndexProgress;
  result?: { questionCount: number; assetCount: number; localPageCount: number; aiPageCount: number };
  error?: string;
};
type IndexJob = { id: string; items: IndexJobItem[] };
export type PapersSection = 'syllabus' | 'library' | 'practice' | 'database' | 'worksheets';
export type PapersLibrarySection = Exclude<PapersSection, 'syllabus' | 'worksheets'>;

type FilterOption = { value: string; label: string };
type PapersFilterMemory = {
  viewMode: ViewMode;
  coursePaper: string;
  databasePapers: PartIAPaperCode[];
  year: string;
  topic: string;
  query: string;
};
type PapersWorkspaceMemory = Partial<Record<PapersLibrarySection, PapersFilterMemory>>;

const partIaPaperCodes: PartIAPaperCode[] = ['1P1', '1P2', '1P3', '1P4'];
const papersWorkspaceMemoryKey = 'workbench.papers.filters.v1';
const editableQuestionTopics: Record<PartIAPaperCode, string[]> = {
  '1P1': ['Mechanics', 'Mechanical Vibrations', 'Thermodynamics', 'Fluid mechanics'],
  '1P2': ['Structures', 'Materials'],
  '1P3': ['Circuits', 'Electronics', 'Electromagnetism'],
  '1P4': questionDatabaseTopicPresets
    .filter((preset) => preset.paper === '1P4')
    .map((preset) => preset.label),
};

function readPapersWorkspaceMemory(): PapersWorkspaceMemory {
  try {
    const value = JSON.parse(window.localStorage.getItem(papersWorkspaceMemoryKey) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value as PapersWorkspaceMemory : {};
  } catch {
    return {};
  }
}

function readPapersFilterMemory(section: PapersLibrarySection): PapersFilterMemory {
  const saved = readPapersWorkspaceMemory()[section];
  const savedPaperCodes = Array.isArray(saved?.databasePapers)
    ? saved.databasePapers.filter((value): value is PartIAPaperCode => partIaPaperCodes.includes(value as PartIAPaperCode))
    : [];
  const savedCoursePaper = saved?.coursePaper;
  const coursePaper = savedCoursePaper === 'all' || partIaPaperCodes.includes(savedCoursePaper as PartIAPaperCode)
    ? savedCoursePaper ?? 'all'
    : 'all';
  const savedYear = saved?.year;
  const year = savedYear === 'all' || /^\d{4}$/.test(savedYear ?? '') ? savedYear ?? 'all' : 'all';

  return {
    viewMode: saved?.viewMode === 'list' ? 'list' : 'preview',
    coursePaper,
    databasePapers: [...new Set(savedPaperCodes.length ? savedPaperCodes : partIaPaperCodes)],
    year,
    topic: typeof saved?.topic === 'string' && saved.topic ? saved.topic : 'all',
    query: typeof saved?.query === 'string' ? saved.query.slice(0, 500) : '',
  };
}

function writePapersFilterMemory(section: PapersLibrarySection, filters: PapersFilterMemory) {
  try {
    window.localStorage.setItem(papersWorkspaceMemoryKey, JSON.stringify({
      ...readPapersWorkspaceMemory(),
      [section]: filters,
    } satisfies PapersWorkspaceMemory));
  } catch {
    // Filters remain usable for this session if local storage is unavailable.
  }
}

type BrandedSelectProps = {
  label: string;
  value: string;
  icon: ReactNode;
  options: FilterOption[];
  onChange: (value: string) => void;
};

function BrandedSelect({ label, value, icon, options, onChange }: BrandedSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="papers-filter-control" ref={rootRef}>
      <button className="papers-filter-trigger" type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span>{selected?.label}</span><ChevronDown size={11} />
      </button>
      {open && (
        <div className="papers-filter-menu" role="listbox" aria-label={label}>
          <div className="papers-filter-menu-brand">
            <span>{icon}</span>
            <div><small>Workbench filter</small><strong>{label}</strong></div>
          </div>
          <div className="papers-filter-menu-options">
            {options.map((option) => (
              <button
                className={option.value === value ? 'is-selected' : ''}
                type="button"
                role="option"
                aria-selected={option.value === value}
                key={option.value}
                onClick={() => { onChange(option.value); setOpen(false); }}
              >
                <span>{option.label}</span>{option.value === value && <Check size={13} />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function DatabasePaperSelect({ values, onChange }: { values: PartIAPaperCode[]; onChange: (values: PartIAPaperCode[]) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerLabel = values.length === partIaPaperCodes.length
    ? 'All papers'
    : values.length === 0
      ? 'Select papers'
      : values.length <= 2 ? values.join(' + ') : `${values.length} papers`;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const togglePaper = (paper: PartIAPaperCode) => {
    onChange(values.includes(paper)
      ? values.filter((value) => value !== paper)
      : partIaPaperCodes.filter((value) => value === paper || values.includes(value)));
  };

  return (
    <div className="papers-filter-control" ref={rootRef}>
      <button className="papers-filter-trigger papers-filter-trigger--papers" type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span>{triggerLabel}</span><ChevronDown size={11} />
      </button>
      {open && (
        <div className="papers-filter-menu papers-filter-menu--paper-multi" role="listbox" aria-label="Part IA papers" aria-multiselectable="true">
          <div className="papers-filter-menu-brand">
            <span><Layers3 size={14} /></span>
            <div><small>Question database</small><strong>Select papers</strong></div>
          </div>
          <div className="papers-filter-menu-options papers-filter-paper-options">
            {partIaPaperCodes.map((paper) => {
              const selected = values.includes(paper);
              return (
                <button className={selected ? 'is-selected' : ''} type="button" role="option" aria-selected={selected} key={paper} onClick={() => togglePaper(paper)}>
                  <span><strong>{paper}</strong><small>{questionDatabaseTopicPresets.filter((preset) => preset.paper === paper).length} topics</small></span>
                  <i className="papers-filter-check">{selected && <Check size={11} />}</i>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function DatabaseTopicSelect({
  value,
  papers,
  options,
  onChange,
}: {
  value: string;
  papers: PartIAPaperCode[];
  options: QuestionDatabaseTopicPreset[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.id === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="papers-filter-control" ref={rootRef}>
      <button className="papers-filter-trigger papers-filter-trigger--topics" type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span>{selected?.label ?? 'All topics'}</span><ChevronDown size={11} />
      </button>
      {open && (
        <div className="papers-filter-menu papers-filter-menu--topic-presets" role="listbox" aria-label="Syllabus topic">
          <div className="papers-filter-menu-brand">
            <span><Tags size={14} /></span>
            <div><small>Syllabus presets</small><strong>Topic</strong></div>
          </div>
          <div className="papers-filter-menu-options papers-filter-topic-options">
            <button className={value === 'all' ? 'is-selected' : ''} type="button" role="option" aria-selected={value === 'all'} onClick={() => { onChange('all'); setOpen(false); }}>
              <span>All topics</span>{value === 'all' && <Check size={13} />}
            </button>
            {papers.map((paper, paperIndex) => {
              const paperOptions = options.filter((option) => option.paper === paper);
              if (!paperOptions.length) return null;
              return (
                <div className={`papers-filter-topic-group ${papers.length > 1 && paperIndex > 0 ? 'has-separator' : ''}`} key={paper}>
                  <div className="papers-filter-topic-group-heading"><strong>{paper}</strong><span>{paperOptions.length} topics</span></div>
                  {paperOptions.map((option) => (
                    <button className={option.id === value ? 'is-selected' : ''} type="button" role="option" aria-selected={option.id === value} key={option.id} onClick={() => { onChange(option.id); setOpen(false); }}>
                      <span>{option.label}</span>{option.id === value && <Check size={13} />}
                    </button>
                  ))}
                </div>
              );
            })}
            {!papers.length && <div className="papers-filter-topic-empty">Select at least one paper</div>}
          </div>
        </div>
      )}
    </div>
  );
}

function groupLabel(paper: AcademicPaper) {
  return paper.kind === 'practice'
    ? `${paper.coursePaper} · ${paper.subject}`
    : `${paper.coursePaper} Tripos papers`;
}

function cleanQuestionExcerpt(value: string) {
  return value
    .replace(/\[\[FIGURE:[^\]]+\]\]/g, '[Figure]')
    .replace(/\\qpart\{([^}]+)\}/g, '($1)')
    .replace(/\\[A-Za-z]+/g, '')
    .replace(/[{}$]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function withoutFigureMarker(value: string, assetId: string) {
  return value
    .split(`[[FIGURE:${assetId}]]`)
    .join('')
    .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n')
    .trim();
}

function questionNumber(question: IndexedPaperQuestion) {
  return Number(question.label.match(/\d+/)?.[0] ?? question.order);
}

function syllabusTopicLabel(id: string) {
  const topic = syllabusTopicLookup.get(id);
  return topic ? { code: topic.code, title: topic.title } : { code: id, title: id };
}

const part1P1CoreTopics = new Set(['fluid mechanics', 'thermodynamics', 'mechanics', 'mechanical vibrations']);

function part1P1CoreTopic(question: IndexedPaperQuestion) {
  const topics = new Set(question.topics.map((topic) => topic.trim().toLowerCase()));
  const number = questionNumber(question);

  // Broad index topics are more reliable than the detailed syllabus codes.
  // Some legacy rows contain two broad labels; the actual 1P1 questions in
  // those rows are thermodynamics questions, while a stray Mechanics label on
  // an early question is an OCR/classification artefact.
  if (topics.has('mechanical vibrations')) return 'mechanical vibrations';
  if (number >= 7 && topics.has('mechanics')) return 'mechanics';
  if (topics.has('thermodynamics')) return 'thermodynamics';
  if (topics.has('fluid mechanics')) return 'fluid mechanics';
  if (topics.has('mechanics')) return 'mechanics';

  // Mechanics occupies the final six questions consistently. This fallback is
  // only used for legacy rows that have no broad topic metadata at all.
  if (number >= 7 && number <= 12) return 'mechanics';
  return null;
}

function questionMatchesTopicPreset(question: IndexedPaperQuestion, preset: QuestionDatabaseTopicPreset) {
  if (question.coursePaper !== preset.paper) return false;

  const presetLabel = preset.label.trim().toLowerCase();

  // 1P4 navigation represents the single dominant syllabus section. A later
  // assessed concept outranks prerequisite techniques such as vectors, while
  // an explicit user edit remains authoritative.
  if (preset.paper === '1P4') {
    const dominantTopic = dominantPartIa1P4Topic(question.text, question.syllabusCodes, question.topics);
    return dominantTopic?.toLowerCase() === presetLabel;
  }

  // Treat the indexed 1P1 core topic as authoritative so a noisy detailed
  // syllabus code cannot leak a question into an unrelated top-level filter.
  if (preset.paper === '1P1') {
    const coreTopic = part1P1CoreTopic(question);
    if (part1P1CoreTopics.has(presetLabel)) return coreTopic === presetLabel;
  }

  const acceptedCodes = new Set([...preset.topicIds, ...preset.topicCodes]);
  if (question.syllabusCodes.some((code) => acceptedCodes.has(code))) return true;
  return question.topics.some((topic) => topic.trim().toLowerCase() === presetLabel);
}

function displayedQuestionTopics(question: IndexedPaperQuestion) {
  if (question.coursePaper !== '1P4') return question.topics;
  const dominantTopic = dominantPartIa1P4Topic(question.text, question.syllabusCodes, question.topics);
  return dominantTopic ? [dominantTopic] : question.topics;
}

function renderPreviewInline(value: string) {
  return value.split(/(\$[^$]+\$)/g).map((segment, index) => {
    if (segment.startsWith('$') && segment.endsWith('$')) {
      return (
        <span
          key={`${segment}-${index}`}
          dangerouslySetInnerHTML={{ __html: katex.renderToString(segment.slice(1, -1), { throwOnError: false }) }}
        />
      );
    }
    const cleaned = segment
      .replace(/\\textbf\{([^}]*)\}/g, '$1')
      .replace(/\\hfill/g, '')
      .trimStart();
    return <Fragment key={`${segment}-${index}`}>{cleaned}</Fragment>;
  });
}

function QuestionPreviewContent({ question }: { question: IndexedPaperQuestion }) {
  const tokens = question.text.split(/(\[\[FIGURE:[^\]]+\]\])/g);
  return (
    <div className="question-preview-content">
      {tokens.flatMap((token, tokenIndex) => {
        const marker = token.match(/^\[\[FIGURE:([^\]]+)\]\]$/)?.[1];
        if (marker) {
          const asset = question.assets.find((candidate) => candidate.id === marker);
          return asset ? [(
            <figure className="question-preview-figure" key={`${marker}-${tokenIndex}`}>
              <img src={`file://${encodeURI(asset.path)}`} alt={asset.description || `Figure for question ${questionNumber(question)}`} />
              {asset.description && <figcaption>{renderPreviewInline(asset.description)}</figcaption>}
            </figure>
          )] : [];
        }
        return token.split(/(\$\$[\s\S]*?\$\$)/g).flatMap((block, blockIndex) => {
          if (!block.trim()) return [];
          if (block.startsWith('$$') && block.endsWith('$$')) {
            return [(
              <div
                className="question-preview-equation"
                key={`${tokenIndex}-equation-${blockIndex}`}
                dangerouslySetInnerHTML={{ __html: katex.renderToString(block.slice(2, -2), { displayMode: true, throwOnError: false }) }}
              />
            )];
          }
          return block.split(/\n{2,}/).flatMap((paragraph, paragraphIndex) => {
            if (!paragraph.trim()) return [];
            const part = paragraph.trim().match(/^\\qpart\{([^}]+)\}\s*([\s\S]*)$/);
            return [(
              <p className={part ? 'question-preview-part' : ''} key={`${tokenIndex}-${blockIndex}-${paragraphIndex}`}>
                {part && <strong>({part[1]})</strong>}
                <span>{renderPreviewInline(part ? part[2] : paragraph.trim())}</span>
              </p>
            )];
          });
        });
      })}
    </div>
  );
}

function selectionKey(item: PaperSelectionItem) {
  return `${item.kind}:${item.id}`;
}

export function PapersWorkspace({
  sidebarToggle,
  section,
  onOpenStudio,
}: {
  sidebarToggle?: React.ReactNode;
  section: PapersLibrarySection;
  onOpenStudio: () => void;
}) {
  const latex = useLatexWorkspace();
  const initialFilters = useRef(readPapersFilterMemory(section)).current;
  const [catalog, setCatalog] = useState<PaperCatalog | null>(null);
  const [questions, setQuestions] = useState<IndexedPaperQuestion[]>([]);
  const [questionsLoaded, setQuestionsLoaded] = useState(false);
  const [aiStatus, setAIStatus] = useState<PaperAIStatus | null>(null);
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [apiSettingsError, setApiSettingsError] = useState<string | null>(null);
  const [savingApiKey, setSavingApiKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(initialFilters.viewMode);
  const [coursePaper, setCoursePaper] = useState(initialFilters.coursePaper);
  const [databasePapers, setDatabasePapers] = useState<PartIAPaperCode[]>(initialFilters.databasePapers);
  const [year, setYear] = useState(initialFilters.year);
  const [topic, setTopic] = useState(initialFilters.topic);
  const [query, setQuery] = useState(initialFilters.query);
  const [selection, setSelection] = useState<PaperSelectionItem[]>([]);
  const [busy, setBusy] = useState<'export' | null>(null);
  const [progress, setProgress] = useState('');
  const [indexJobs, setIndexJobs] = useState<IndexJob[]>([]);
  const indexJobCounter = useRef(0);
  const [previewPaper, setPreviewPaper] = useState<AcademicPaper | null>(null);
  const [previewPaperData, setPreviewPaperData] = useState<Uint8Array | null>(null);
  const [previewPaperError, setPreviewPaperError] = useState<string | null>(null);
  const [loadingPreviewPaper, setLoadingPreviewPaper] = useState(false);
  const [previewQuestion, setPreviewQuestion] = useState<IndexedPaperQuestion | null>(null);
  const [topicEditorQuestion, setTopicEditorQuestion] = useState<IndexedPaperQuestion | null>(null);
  const [topicDraft, setTopicDraft] = useState('');
  const [topicEditorError, setTopicEditorError] = useState<string | null>(null);
  const [savingQuestionTopic, setSavingQuestionTopic] = useState(false);
  const [sourceEditorQuestion, setSourceEditorQuestion] = useState<IndexedPaperQuestion | null>(null);
  const [sourceDraft, setSourceDraft] = useState('');
  const [sourceEditorError, setSourceEditorError] = useState<string | null>(null);
  const [savingQuestionSource, setSavingQuestionSource] = useState(false);
  const [uploadingQuestionAssetId, setUploadingQuestionAssetId] = useState<string | null>(null);
  const [deletingQuestionAssetId, setDeletingQuestionAssetId] = useState<string | null>(null);
  const [draggedQuestionAssetId, setDraggedQuestionAssetId] = useState<string | null>(null);
  const [questionAssetError, setQuestionAssetError] = useState<string | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportTarget, setExportTarget] = useState<'current' | 'new'>('new');
  const [exportOptions, setExportOptions] = useState<PaperExportOptions>({
    showTopicTag: false,
    showSourceCode: false,
    autoNumberQuestions: true,
  });
  const [newExportProjectName, setNewExportProjectName] = useState('');
  const [exportDialogError, setExportDialogError] = useState<string | null>(null);

  const refreshCatalog = async () => {
    try {
      setCatalog(await window.workbench.papers.list());
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const refreshQuestions = async () => {
    try {
      setQuestions(await window.workbench.papers.listQuestions());
      setQuestionsLoaded(true);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  useEffect(() => {
    void refreshCatalog();
    void window.workbench.papers.getAIStatus().then(setAIStatus);
    return window.workbench.papers.onIndexProgress((nextProgress) => {
      setIndexJobs((current) => current.map((job) => ({
        ...job,
        items: job.items.map((item) => item.paperId === nextProgress.paperId && item.status === 'running'
          ? { ...item, progress: nextProgress }
          : item),
      })));
    });
  }, []);

  useEffect(() => {
    if (section !== 'practice') void refreshQuestions();
  }, [section]);

  useEffect(() => {
    writePapersFilterMemory(section, {
      viewMode,
      coursePaper,
      databasePapers,
      year,
      topic,
      query,
    });
  }, [coursePaper, databasePapers, query, section, topic, viewMode, year]);

  useEffect(() => {
    if (!progress || busy) return;
    const timeout = window.setTimeout(() => setProgress(''), 5_000);
    return () => window.clearTimeout(timeout);
  }, [busy, progress]);

  const topics = useMemo(
    () => [...new Set((catalog?.papers ?? [])
      .filter((paper) => section === 'practice' ? paper.kind === 'practice' : paper.kind === 'tripos')
      .flatMap((paper) => paper.topics))].sort(),
    [catalog, section],
  );
  const databaseTopicOptions = useMemo(
    () => questionDatabaseTopicPresets.filter((preset) => databasePapers.includes(preset.paper)),
    [databasePapers],
  );
  const years = useMemo(
    () => [...new Set((catalog?.papers ?? []).flatMap((paper) => paper.year ? [paper.year] : []))].sort((a, b) => b - a),
    [catalog],
  );

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const effectiveKind: PaperKind = section === 'practice' ? 'practice' : 'tripos';
    return (catalog?.papers ?? []).filter((paper) => {
      if (paper.kind !== effectiveKind) return false;
      if (coursePaper !== 'all' && paper.coursePaper !== coursePaper) return false;
      if (year !== 'all' && paper.year !== Number(year)) return false;
      if (topic !== 'all' && !paper.topics.includes(topic)) return false;
      if (normalizedQuery && !`${paper.title} ${paper.subject} ${paper.year ?? ''} ${paper.topics.join(' ')}`.toLowerCase().includes(normalizedQuery)) return false;
      return true;
    });
  }, [catalog, coursePaper, query, section, topic, year]);

  const visibleQuestions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const selectedTopicPreset = topic === 'all' ? null : questionDatabaseTopicPresets.find((preset) => preset.id === topic);
    return questions.filter((question) => {
      if (!databasePapers.includes(question.coursePaper as PartIAPaperCode)) return false;
      if (selectedTopicPreset && !questionMatchesTopicPreset(question, selectedTopicPreset)) return false;
      const syllabusSearch = question.syllabusCodes.map((code) => {
        const detail = syllabusTopicLabel(code);
        return `${detail.code} ${detail.title}`;
      }).join(' ');
      if (normalizedQuery && !`${question.label} ${question.paperTitle} ${question.text} ${question.topics.join(' ')} ${syllabusSearch}`.toLowerCase().includes(normalizedQuery)) return false;
      return true;
    });
  }, [databasePapers, query, questions, topic]);

  const previewQuestionIndex = previewQuestion
    ? visibleQuestions.findIndex((question) => question.id === previewQuestion.id)
    : -1;
  const previousPreviewQuestion = previewQuestionIndex > 0 ? visibleQuestions[previewQuestionIndex - 1] : null;
  const nextPreviewQuestion = previewQuestionIndex >= 0 && previewQuestionIndex < visibleQuestions.length - 1
    ? visibleQuestions[previewQuestionIndex + 1]
    : null;

  useEffect(() => {
    if (!previewQuestion || topicEditorQuestion || sourceEditorQuestion) return;
    const navigatePreview = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return;
      const currentIndex = visibleQuestions.findIndex((question) => question.id === previewQuestion.id);
      if (event.key === 'ArrowLeft' && currentIndex > 0) {
        event.preventDefault();
        setPreviewQuestion(visibleQuestions[currentIndex - 1]);
      } else if (event.key === 'ArrowRight' && currentIndex >= 0 && currentIndex < visibleQuestions.length - 1) {
        event.preventDefault();
        setPreviewQuestion(visibleQuestions[currentIndex + 1]);
      }
    };
    window.addEventListener('keydown', navigatePreview);
    return () => window.removeEventListener('keydown', navigatePreview);
  }, [previewQuestion, sourceEditorQuestion, topicEditorQuestion, visibleQuestions]);

  useEffect(() => {
    if (section === 'database' && topic !== 'all' && !databaseTopicOptions.some((preset) => preset.id === topic)) {
      setTopic('all');
    }
  }, [databaseTopicOptions, section, topic]);

  const groups = useMemo(() => {
    const grouped = new Map<string, AcademicPaper[]>();
    for (const paper of filtered) {
      const label = groupLabel(paper);
      grouped.set(label, [...(grouped.get(label) ?? []), paper]);
    }
    return [...grouped].map(([label, papers]) => ({
      label,
      papers: papers.sort((left, right) => (right.year ?? 0) - (left.year ?? 0) || (left.number ?? 0) - (right.number ?? 0)),
    }));
  }, [filtered]);

  const selectedPapers = selection
    .filter((item) => item.kind === 'paper')
    .map((item) => catalog?.papers.find((paper) => paper.id === item.id))
    .filter((paper): paper is AcademicPaper => Boolean(paper));
  const allSelectedPapersIndexed = selectedPapers.length > 0 && selectedPapers.every((paper) => paper.transcribed);
  const indexingPaperIds = useMemo(() => new Set(indexJobs.flatMap((job) => job.items
    .filter((item) => item.status === 'running')
    .map((item) => item.paperId))), [indexJobs]);
  const indexableSelectedPapers = selectedPapers.filter((paper) => !indexingPaperIds.has(paper.id));

  const resolvedSelection = selection.flatMap((item) => {
    if (item.kind === 'paper') {
      const paper = catalog?.papers.find((candidate) => candidate.id === item.id);
      return paper ? [{ item, title: paper.title, detail: paper.topics.join(' · ') }] : [];
    }
    const question = questions.find((candidate) => candidate.id === item.id);
    return question ? [{ item, title: `${question.label} · ${question.paperTitle}`, detail: displayedQuestionTopics(question).join(' · ') }] : [];
  });

  const isSelected = (item: PaperSelectionItem) => selection.some((candidate) => selectionKey(candidate) === selectionKey(item));

  const toggleSelection = (item: PaperSelectionItem) => {
    setSelection((current) => current.some((candidate) => selectionKey(candidate) === selectionKey(item))
      ? current.filter((candidate) => selectionKey(candidate) !== selectionKey(item))
      : [...current, item]);
  };

  const togglePaper = (paperId: string) => toggleSelection({ kind: 'paper', id: paperId });
  const toggleQuestion = (questionId: string) => toggleSelection({ kind: 'question', id: questionId });
  const allVisibleQuestionsSelected = visibleQuestions.length > 0
    && visibleQuestions.every((question) => isSelected({ kind: 'question', id: question.id }));
  const toggleAllVisibleQuestions = () => {
    const visibleQuestionIds = new Set(visibleQuestions.map((question) => question.id));
    setSelection((current) => {
      const retained = current.filter((item) => item.kind !== 'question' || !visibleQuestionIds.has(item.id));
      if (allVisibleQuestionsSelected) return retained;
      return [...retained, ...visibleQuestions.map((question) => ({ kind: 'question' as const, id: question.id }))];
    });
  };

  const openPracticePaperPreview = async (paper: AcademicPaper) => {
    setPreviewPaper(paper);
    setPreviewPaperData(null);
    setPreviewPaperError(null);
    setLoadingPreviewPaper(true);
    try {
      setPreviewPaperData(new Uint8Array(await window.workbench.papers.readPdf(paper.relativePath)));
    } catch (reason) {
      setPreviewPaperError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoadingPreviewPaper(false);
    }
  };

  const openTopicEditor = (question: IndexedPaperQuestion) => {
    const options = editableQuestionTopics[question.coursePaper];
    const displayedTopics = displayedQuestionTopics(question);
    const currentTopic = options.find((option) => (
      [...question.topics, ...displayedTopics]
        .some((topicName) => topicName.toLowerCase() === option.toLowerCase())
    ));
    setTopicEditorQuestion(question);
    setTopicDraft(currentTopic ?? options[0]);
    setTopicEditorError(null);
  };

  const openSourceEditor = (question: IndexedPaperQuestion) => {
    setSourceEditorQuestion(question);
    setSourceDraft(question.text);
    setSourceEditorError(null);
    setQuestionAssetError(null);
  };

  const uploadQuestionAsset = async (file: File, assetId: string | null) => {
    if (!sourceEditorQuestion || uploadingQuestionAssetId || deletingQuestionAssetId) return;
    const uploadKey = assetId ?? 'new';
    setUploadingQuestionAssetId(uploadKey);
    setQuestionAssetError(null);
    try {
      const existingAssetIds = new Set(sourceEditorQuestion.assets.map((asset) => asset.id));
      const bytes = new Uint8Array(await file.arrayBuffer());
      const updatedQuestion = await window.workbench.papers.updateQuestionAsset(sourceEditorQuestion.id, assetId, bytes, file.name);
      if (!assetId) {
        const addedAsset = updatedQuestion.assets.find((asset) => !existingAssetIds.has(asset.id));
        if (addedAsset) {
          const marker = `[[FIGURE:${addedAsset.id}]]`;
          setSourceDraft((current) => current.includes(marker) ? current : `${current.trimEnd()}\n\n${marker}`);
        }
      }
      setQuestions((current) => current.map((question) => question.id === updatedQuestion.id ? updatedQuestion : question));
      setPreviewQuestion((current) => current?.id === updatedQuestion.id ? updatedQuestion : current);
      setSourceEditorQuestion(updatedQuestion);
    } catch (reason) {
      setQuestionAssetError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setUploadingQuestionAssetId(null);
      setDraggedQuestionAssetId(null);
    }
  };

  const deleteQuestionAsset = async (assetId: string, figureNumber: number) => {
    if (!sourceEditorQuestion || uploadingQuestionAssetId || deletingQuestionAssetId) return;
    const confirmed = window.confirm(`Delete Figure ${figureNumber}?\n\nIts marker will be removed from the question source. The image file will be moved to Trash.`);
    if (!confirmed) return;

    setDeletingQuestionAssetId(assetId);
    setQuestionAssetError(null);
    try {
      const updatedQuestion = await window.workbench.papers.deleteQuestionAsset(sourceEditorQuestion.id, assetId);
      setSourceDraft((current) => withoutFigureMarker(current, assetId));
      setQuestions((current) => current.map((question) => question.id === updatedQuestion.id ? updatedQuestion : question));
      setPreviewQuestion((current) => current?.id === updatedQuestion.id ? updatedQuestion : current);
      setSourceEditorQuestion(updatedQuestion);
    } catch (reason) {
      setQuestionAssetError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDeletingQuestionAssetId(null);
    }
  };

  const dropQuestionAsset = (event: ReactDragEvent<HTMLElement>, assetId: string | null) => {
    event.preventDefault();
    const file = Array.from(event.dataTransfer.files).find((candidate) => candidate.type.startsWith('image/'));
    if (!file) {
      setQuestionAssetError('Drop a supported image file here.');
      setDraggedQuestionAssetId(null);
      return;
    }
    void uploadQuestionAsset(file, assetId);
  };

  const saveQuestionTopic = async () => {
    if (!topicEditorQuestion || !topicDraft || savingQuestionTopic) return;
    setSavingQuestionTopic(true);
    setTopicEditorError(null);
    try {
      const updatedQuestion = await window.workbench.papers.updateQuestionTopics(topicEditorQuestion.id, [topicDraft]);
      setQuestions((current) => current.map((question) => question.id === updatedQuestion.id ? updatedQuestion : question));
      setPreviewQuestion((current) => current?.id === updatedQuestion.id ? updatedQuestion : current);
      setTopicEditorQuestion(null);
      setTopicDraft('');
    } catch (reason) {
      setTopicEditorError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingQuestionTopic(false);
    }
  };

  const saveQuestionSource = async () => {
    if (!sourceEditorQuestion || !sourceDraft.trim() || savingQuestionSource) return;
    setSavingQuestionSource(true);
    setSourceEditorError(null);
    try {
      const updatedQuestion = await window.workbench.papers.updateQuestionSource(sourceEditorQuestion.id, sourceDraft);
      setQuestions((current) => current.map((question) => question.id === updatedQuestion.id ? updatedQuestion : question));
      setPreviewQuestion((current) => current?.id === updatedQuestion.id ? updatedQuestion : current);
      setSourceEditorQuestion(null);
      setSourceDraft('');
    } catch (reason) {
      setSourceEditorError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingQuestionSource(false);
    }
  };

  const animatePaperToSelection = (paper: AcademicPaper, source: HTMLButtonElement) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const sourceRect = source.getBoundingClientRect();
    const clone = source.cloneNode(true) as HTMLButtonElement;
    const sourceCanvas = source.querySelector('canvas');
    const cloneCanvas = clone.querySelector('canvas');
    if (sourceCanvas && cloneCanvas) {
      try {
        const image = document.createElement('img');
        image.src = sourceCanvas.toDataURL('image/png');
        image.className = 'paper-flight-preview';
        cloneCanvas.replaceWith(image);
      } catch {
        cloneCanvas.remove();
      }
    }
    clone.classList.add('paper-selection-flight');
    clone.setAttribute('aria-hidden', 'true');
    clone.removeAttribute('aria-pressed');
    Object.assign(clone.style, {
      left: `${sourceRect.left}px`, top: `${sourceRect.top}px`, width: `${sourceRect.width}px`, height: `${sourceRect.height}px`,
    });
    document.body.append(clone);
    source.animate(
      [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(1px) scale(0.965)', offset: 0.48 }, { transform: 'translateY(0) scale(1)' }],
      { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
    );
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-selection-target="paper:${CSS.escape(paper.id)}"]`);
      if (!target) { clone.remove(); return; }
      const targetRect = target.getBoundingClientRect();
      const x = targetRect.left - sourceRect.left;
      const y = targetRect.top - sourceRect.top;
      const scale = Math.min(targetRect.width / sourceRect.width, targetRect.height / sourceRect.height);
      const flight = clone.animate([
        { transform: 'translate3d(0, 0, 0) scale(1) rotate(0)', opacity: 0.96 },
        { transform: 'translate3d(0, -3px, 0) scale(0.92) rotate(-0.35deg)', opacity: 1, offset: 0.14 },
        { transform: `translate3d(${x * 0.7}px, ${y * 0.52 - 22}px, 0) scale(${Math.max(scale * 1.8, 0.42)}) rotate(0.7deg)`, opacity: 0.82, offset: 0.66 },
        { transform: `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotate(0)`, opacity: 0.12 },
      ], { duration: 720, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
      flight.addEventListener('finish', () => {
        clone.remove();
        target.animate(
          [{ transform: 'scale(0.86)', opacity: 0.4 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.58 }, { transform: 'scale(1)', opacity: 1 }],
          { duration: 330, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      });
    }));
  };

  const togglePaperFromCard = (paper: AcademicPaper, event: ReactMouseEvent<HTMLButtonElement>) => {
    if (section === 'practice') {
      void openPracticePaperPreview(paper);
      return;
    }
    if (indexingPaperIds.has(paper.id)) return;
    const item: PaperSelectionItem = { kind: 'paper', id: paper.id };
    if (isSelected(item)) { toggleSelection(item); return; }
    setSelection((current) => [...current, item]);
    animatePaperToSelection(paper, event.currentTarget);
  };

  const moveSelection = (index: number, direction: -1 | 1) => {
    setSelection((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  };

  const transcribeSelection = async () => {
    const papers = indexableSelectedPapers;
    if (!papers.length || busy === 'export') return;
    const paperIds = new Set(papers.map((paper) => paper.id));
    const jobId = `index-${Date.now()}-${indexJobCounter.current += 1}`;
    const initialProgress: PaperIndexProgress = { paperId: '', stage: 'preparing', completedPages: 0, totalPages: 0 };
    setError(null);
    setSelection((current) => current.filter((item) => item.kind !== 'paper' || !paperIds.has(item.id)));
    setIndexJobs((current) => [{
      id: jobId,
      items: papers.map((paper) => ({
        paperId: paper.id,
        title: paper.title,
        status: 'running',
        progress: { ...initialProgress, paperId: paper.id },
      })),
    }, ...current]);

    await Promise.all(papers.map(async (paper) => {
      try {
        const result = await window.workbench.papers.transcribe(paper.id);
        setIndexJobs((current) => current.map((job) => job.id === jobId ? {
          ...job,
          items: job.items.map((item) => item.paperId === paper.id ? {
            ...item,
            status: 'complete',
            progress: { ...item.progress, stage: 'complete', completedPages: item.progress.totalPages },
            result: {
              questionCount: result.questionCount,
              assetCount: result.assetCount,
              localPageCount: result.localPageCount ?? 0,
              aiPageCount: result.aiPageCount ?? 0,
            },
          } : item),
        } : job));
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : String(reason);
        setIndexJobs((current) => current.map((job) => job.id === jobId ? {
          ...job,
          items: job.items.map((item) => item.paperId === paper.id ? { ...item, status: 'error', error: message } : item),
        } : job));
      }
    }));
    await Promise.all([refreshCatalog(), refreshQuestions()]);
  };

  const exportSelection = async () => {
    if (!selection.length || busy) return;
    if (exportTarget === 'new' && !newExportProjectName.trim()) {
      setExportDialogError('Enter a name for the new Studio project.');
      return;
    }
    setBusy('export');
    setError(null);
    setExportDialogError(null);
    setProgress(`Preparing ${selection.length} selected ${selection.length === 1 ? 'item' : 'items'} for Studio`);
    try {
      if (exportTarget === 'new') {
        await latex.createProject(newExportProjectName.trim());
      } else {
        await latex.save();
      }
      const result = await window.workbench.papers.exportSelection(selection, exportOptions);
      await latex.refreshProject(result.relativePath);
      await latex.compile();
      setExportDialogOpen(false);
      setNewExportProjectName('');
      onOpenStudio();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      setExportDialogError(message);
      setProgress('');
    } finally {
      setBusy(null);
    }
  };

  const saveApiKey = async () => {
    if (!apiKeyDraft.trim() || savingApiKey) return;
    setSavingApiKey(true);
    setApiSettingsError(null);
    try {
      setAIStatus(await window.workbench.papers.setApiKey(apiKeyDraft));
      setApiKeyDraft('');
      setApiSettingsOpen(false);
    } catch (reason) {
      setApiSettingsError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingApiKey(false);
    }
  };

  const clearApiKey = async () => {
    setAIStatus(await window.workbench.papers.clearApiKey());
    setApiKeyDraft('');
  };

  const heading = section === 'practice'
    ? { title: 'Practice Papers', subtitle: `${(catalog?.papers ?? []).filter((paper) => paper.kind === 'practice').length} examples arranged by Part IA paper and subject` }
    : section === 'database'
      ? { title: 'Question Database', subtitle: `${questions.length} indexed questions ready to search and assemble` }
      : { title: 'Part IA Papers', subtitle: `${(catalog?.papers ?? []).filter((paper) => paper.kind === 'tripos').length} Tripos papers stored locally · cribs excluded` };

  const courseOptions = [{ value: 'all', label: '1P1–1P4' }, ...['1P1', '1P2', '1P3', '1P4'].map((value) => ({ value, label: value }))];
  const yearOptions = [{ value: 'all', label: 'All years' }, ...years.map((value) => ({ value: String(value), label: String(value) }))];
  const topicOptions = [{ value: 'all', label: 'All topics' }, ...topics.map((value) => ({ value, label: value }))];

  return (
    <section className="papers-workspace">
      <header className="papers-titlebar drag-region">{sidebarToggle}<span>Part IA paper workspace</span></header>
      <div className="papers-layout">
        <main className="papers-main">
          <div className="papers-heading">
            <div>
              <span className="papers-eyebrow">Cambridge Engineering · Year 1</span>
              <h1>{heading.title}</h1>
              <p>{heading.subtitle}</p>
            </div>
            <div className="papers-heading-actions">
              <button className="secondary-action" type="button" onClick={() => { setApiSettingsError(null); setApiSettingsOpen(true); }}>
                {aiStatus?.configured ? <ShieldCheck size={14} /> : <KeyRound size={14} />}{aiStatus?.configured ? 'AI fallback ready' : 'Set up AI fallback'}
              </button>
              <button className="secondary-action" type="button" onClick={() => void window.workbench.papers.revealArchive()}><FolderOpen size={14} />Open archive</button>
            </div>
          </div>

          <div className="papers-controls">
            <label className="papers-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={section === 'database' ? 'Search indexed questions' : 'Search papers and topics'} /></label>
            {section === 'database'
              ? <DatabasePaperSelect values={databasePapers} onChange={setDatabasePapers} />
              : <BrandedSelect label="Part IA paper" value={coursePaper} onChange={setCoursePaper} icon={<Layers3 size={14} />} options={courseOptions} />}
            {section === 'library' && <BrandedSelect label="Year" value={year} onChange={setYear} icon={<CalendarDays size={14} />} options={yearOptions} />}
            {section === 'database'
              ? <DatabaseTopicSelect value={topic} papers={databasePapers} options={databaseTopicOptions} onChange={setTopic} />
              : <BrandedSelect label="Topic" value={topic} onChange={setTopic} icon={<Tags size={14} />} options={topicOptions} />}
            {section !== 'database' ? (
              <div className="papers-view-switch" role="tablist" aria-label="Paper view">
                <button className={viewMode === 'preview' ? 'active' : ''} type="button" onClick={() => setViewMode('preview')}><Grid2X2 size={13} />Preview</button>
                <button className={viewMode === 'list' ? 'active' : ''} type="button" onClick={() => setViewMode('list')}><List size={13} />List</button>
              </div>
            ) : (
              <div className="question-database-bulk">
                <span className="papers-control-count">{visibleQuestions.length} results</span>
                <button type="button" disabled={!visibleQuestions.length} aria-pressed={allVisibleQuestionsSelected} onClick={toggleAllVisibleQuestions}>
                  <span className={`question-selection-square ${allVisibleQuestionsSelected ? 'is-selected' : ''}`}>{allVisibleQuestionsSelected && <Check size={10} />}</span>
                  {allVisibleQuestionsSelected ? 'Clear visible' : 'Select all'}
                </button>
              </div>
            )}
          </div>

          {error && <div className="papers-error">{error}</div>}
          {progress && (
            <div className={`papers-progress ${busy ? 'is-busy' : 'is-complete'}`} role="status" aria-live="polite">
              {busy ? <LoaderCircle size={13} /> : <Check size={13} />}
              <div className="papers-progress-copy"><span>{progress}</span></div>
              {!busy && <button type="button" onClick={() => setProgress('')} aria-label="Dismiss completed status"><X size={12} /></button>}
            </div>
          )}
          {indexJobs.length > 0 && <div className="papers-index-jobs">
            {indexJobs.map((job) => {
              const runningItems = job.items.filter((item) => item.status === 'running');
              const completeItems = job.items.filter((item) => item.status === 'complete');
              const failedItems = job.items.filter((item) => item.status === 'error');
              const totalPages = job.items.reduce((sum, item) => sum + item.progress.totalPages, 0);
              const completedPages = job.items.reduce((sum, item) => sum + Math.min(item.progress.completedPages, item.progress.totalPages), 0);
              const percentage = totalPages ? Math.round((completedPages / totalPages) * 100) : 0;
              const questionCount = completeItems.reduce((sum, item) => sum + (item.result?.questionCount ?? 0), 0);
              const assetCount = completeItems.reduce((sum, item) => sum + (item.result?.assetCount ?? 0), 0);
              const finished = runningItems.length === 0;
              return (
                <div className={`papers-index-job ${finished ? failedItems.length ? 'has-error' : 'is-complete' : 'is-running'}`} role="status" aria-live="polite" key={job.id}>
                  <span className="papers-index-completion-icon">{finished ? failedItems.length ? <X size={15} /> : <Check size={15} /> : <LoaderCircle size={15} />}</span>
                  <div className="papers-index-job-copy">
                    <strong>{finished ? failedItems.length ? 'Index finished with errors' : 'Index complete' : `Indexing ${job.items.length} ${job.items.length === 1 ? 'paper' : 'papers'} in parallel`}</strong>
                    <span>{finished
                      ? `${completeItems.length} completed${questionCount ? ` · ${questionCount} questions` : ''}${assetCount ? ` · ${assetCount} figures` : ''}${failedItems.length ? ` · ${failedItems.length} failed` : ''}`
                      : `${completeItems.length} complete · ${runningItems.length} active`}</span>
                    {!finished && <div className="papers-index-progress-row">
                      <div className={`papers-index-progress-track ${totalPages ? '' : 'is-indeterminate'}`} role="progressbar" aria-label="Batch indexing progress" aria-valuemin={0} aria-valuemax={totalPages || undefined} aria-valuenow={totalPages ? completedPages : undefined}><i style={totalPages ? { width: `${percentage}%` } : undefined} /></div>
                      <small>{totalPages ? `${completedPages} / ${totalPages} pages` : 'Preparing'}</small>
                    </div>}
                    {failedItems.length > 0 && <small title={failedItems.map((item) => `${item.title}: ${item.error}`).join('\n')}>{failedItems.map((item) => item.title).join(', ')} failed</small>}
                  </div>
                  {finished && <button type="button" onClick={() => setIndexJobs((current) => current.filter((candidate) => candidate.id !== job.id))} aria-label="Dismiss index result"><X size={13} /></button>}
                </div>
              );
            })}
          </div>}

          <div className="papers-results">
            {section === 'database' ? (
              <div className="question-database">
                {visibleQuestions.map((question) => {
                  const selected = isSelected({ kind: 'question', id: question.id });
                  return (
                    <article
                      className={`question-database-row ${selected ? 'question-database-row--selected' : ''}`}
                      key={question.id}
                      onClick={(event) => {
                        if ((event.target as Element).closest('button')) return;
                        toggleQuestion(question.id);
                      }}
                    >
                      <button className={`question-database-select-square ${selected ? 'is-selected' : ''}`} type="button" aria-label={`${selected ? 'Deselect' : 'Select'} question ${questionNumber(question)}`} aria-pressed={selected} onClick={() => toggleQuestion(question.id)}>
                        {selected && <Check size={11} />}
                      </button>
                      <div className="question-database-copy">
                        <div className="question-database-meta">
                          <span>{question.coursePaper}</span>{question.year && <span>{question.year}</span>}
                          <span>Q{questionNumber(question)}</span>
                          {displayedQuestionTopics(question).map((value) => <span key={value}>{value}</span>)}
                          {question.syllabusCodes.map((value) => {
                            const detail = syllabusTopicLabel(value);
                            return <span className="question-database-syllabus-code" title={detail.title} key={value}>{detail.code}</span>;
                          })}
                          {question.assets.length > 0 && <span>{question.assets.length} {question.assets.length === 1 ? 'figure' : 'figures'}</span>}
                        </div>
                        <p>{cleanQuestionExcerpt(question.text)}</p>
                      </div>
                      <div className="question-database-actions">
                        <button className="question-database-preview" type="button" onClick={() => setPreviewQuestion(question)}><Eye size={13} />Preview</button>
                      </div>
                    </article>
                  );
                })}
                {questionsLoaded && !visibleQuestions.length && (
                  <div className="papers-empty"><Database size={24} /><strong>{questions.length ? 'No matching questions' : 'No indexed questions yet'}</strong><span>{questions.length ? 'Try clearing a filter or search.' : 'Select papers in the library, then choose Transcribe & index.'}</span></div>
                )}
              </div>
            ) : viewMode === 'preview' ? groups.map((group) => (
              <section className="paper-group" key={group.label}>
                <div className="paper-group-heading"><h2>{group.label}</h2><span>{group.papers.length} papers</span></div>
                <div className="paper-card-strip">
                  {group.papers.map((paper) => {
                    const selected = section !== 'practice' && isSelected({ kind: 'paper', id: paper.id });
                    const indexing = indexingPaperIds.has(paper.id);
                    return (
                      <article className={`paper-card ${selected ? 'paper-card--selected' : ''}`} key={paper.id}>
                        <button className="paper-cover-button" type="button" aria-pressed={section === 'practice' ? undefined : selected} aria-label={section === 'practice' ? `Preview ${paper.title}` : undefined} onClick={(event) => togglePaperFromCard(paper, event)} onDoubleClick={section === 'practice' ? undefined : () => void window.workbench.papers.open(paper.relativePath)}>
                          <span className="paper-cover-badge">{paper.year ?? `EP ${paper.number}`}</span>
                          {indexing ? <span className="paper-indexed-badge is-indexing"><LoaderCircle size={10} />Indexing</span> : paper.transcribed && <span className="paper-indexed-badge"><Sparkles size={10} />Indexed</span>}
                          {selected && <span className="paper-selected-badge"><Check size={12} /></span>}
                          <PaperThumbnail paper={paper} />
                        </button>
                        <button className="paper-card-title" type="button" onClick={() => section === 'practice' ? void openPracticePaperPreview(paper) : !indexing && togglePaper(paper.id)}>{paper.title}</button>
                        <div className="paper-card-meta"><span>{paper.coursePaper}</span><span>{paper.kind === 'tripos' ? 'Tripos' : 'Practice'}</span></div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )) : (
              <div className="paper-list">
                <div className="paper-list-header"><span /><span>Paper</span><span>Type</span><span>Topic</span><span>Status</span></div>
                {filtered.map((paper) => {
                  const selected = section !== 'practice' && isSelected({ kind: 'paper', id: paper.id });
                  const indexing = indexingPaperIds.has(paper.id);
                  return (
                    <button className={`paper-list-row ${selected ? 'paper-list-row--selected' : ''}`} type="button" key={paper.id} onClick={() => section === 'practice' ? void openPracticePaperPreview(paper) : !indexing && togglePaper(paper.id)} onDoubleClick={section === 'practice' ? undefined : () => void window.workbench.papers.open(paper.relativePath)}>
                      <span className="paper-list-check">{selected && <Check size={12} />}</span>
                      <span><strong>{paper.title}</strong><small>{paper.relativePath}</small></span>
                      <span>{paper.kind === 'tripos' ? paper.year : `EP ${paper.number}`}</span><span>{paper.topics.join(', ')}</span>
                      <span className={paper.transcribed || indexing ? 'is-indexed' : ''}>{indexing ? 'Indexing…' : paper.transcribed ? 'Indexed' : 'Local PDF'}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {section !== 'database' && !filtered.length && <div className="papers-empty"><FileOutput size={24} /><strong>No matching papers</strong><span>Try clearing a filter or search.</span></div>}
          </div>
        </main>

        {section !== 'practice' && resolvedSelection.length > 0 && (
          <aside className="paper-selection">
            <div className="paper-selection-heading"><div><strong>Selection</strong><span>{resolvedSelection.length} items · ready to arrange</span></div><button type="button" onClick={() => setSelection([])} aria-label="Clear selection"><Trash2 size={14} /></button></div>
            <div className="paper-selection-list">
              {resolvedSelection.map((entry, index) => (
                <div className="paper-selection-row" key={selectionKey(entry.item)}>
                  <span className={`paper-selection-miniature ${entry.item.kind === 'question' ? 'paper-selection-miniature--question' : ''}`} data-selection-target={selectionKey(entry.item)}><em>{entry.item.kind === 'question' ? 'Q' : index + 1}</em></span>
                  <div><strong>{entry.title}</strong><small>{entry.detail}</small></div>
                  <div><button type="button" aria-label="Move up" onClick={() => moveSelection(index, -1)} disabled={index === 0}><ArrowUp size={12} /></button><button type="button" aria-label="Move down" onClick={() => moveSelection(index, 1)} disabled={index === resolvedSelection.length - 1}><ArrowDown size={12} /></button><button type="button" aria-label="Remove" onClick={() => toggleSelection(entry.item)}><X size={12} /></button></div>
                </div>
              ))}
            </div>
            <div className="paper-selection-actions">
              <button className="secondary-action" type="button" onClick={() => void transcribeSelection()} disabled={busy === 'export' || !indexableSelectedPapers.length}>
                <Sparkles size={13} />
                {`${allSelectedPapersIndexed ? 'Re-index' : 'Index'} ${indexableSelectedPapers.length ? `${indexableSelectedPapers.length} ${indexableSelectedPapers.length === 1 ? 'paper' : 'papers'}` : 'papers'}`}
              </button>
              <button className="primary-action" type="button" onClick={() => { setExportTarget('new'); setExportDialogError(null); setExportDialogOpen(true); }} disabled={Boolean(busy)}>{busy === 'export' ? <LoaderCircle size={13} /> : <FileOutput size={13} />}Export to Studio</button>
            </div>
          </aside>
        )}
      </div>

      {previewPaper && (
        <div className="dialog-backdrop practice-preview-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewPaper(null); }}>
          <section className="practice-preview-dialog" role="dialog" aria-modal="true" aria-label={`Preview ${previewPaper.title}`}>
            <header>
              <div><span>PRACTICE PAPER</span><h2>{previewPaper.title}</h2><p>{previewPaper.coursePaper} · {previewPaper.subject}</p></div>
              <button type="button" aria-label="Close practice paper preview" onClick={() => setPreviewPaper(null)}><X size={15} /></button>
            </header>
            {previewPaperError
              ? <div className="practice-preview-error"><FileOutput size={24} /><strong>Preview unavailable</strong><span>{previewPaperError}</span><button className="secondary-action" type="button" onClick={() => void openPracticePaperPreview(previewPaper)}>Try again</button></div>
              : <PdfPreview data={previewPaperData} compiling={loadingPreviewPaper} syncTarget={null} onInverseSync={async () => null} title={previewPaper.title} sourceProject="Papers" readOnly />}
          </section>
        </div>
      )}

      {previewQuestion && (
        <div className="dialog-backdrop question-preview-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewQuestion(null); }}>
          <section className="question-preview-dialog" role="dialog" aria-modal="true" aria-label={`Preview question ${questionNumber(previewQuestion)}`}>
            <header>
              <div><span>QUESTION PREVIEW</span><h2>Question {questionNumber(previewQuestion)}</h2><p>{previewQuestion.paperTitle} · {displayedQuestionTopics(previewQuestion).join(' · ')}</p></div>
              <div className="question-preview-header-actions">
                <div className="question-preview-navigation">
                  <button type="button" disabled={!previousPreviewQuestion} aria-label="Previous question" title="Previous question (Left arrow)" onClick={() => previousPreviewQuestion && setPreviewQuestion(previousPreviewQuestion)}><ChevronLeft size={14} /></button>
                  <span>{previewQuestionIndex >= 0 ? previewQuestionIndex + 1 : '–'} / {visibleQuestions.length}</span>
                  <button type="button" disabled={!nextPreviewQuestion} aria-label="Next question" title="Next question (Right arrow)" onClick={() => nextPreviewQuestion && setPreviewQuestion(nextPreviewQuestion)}><ChevronRight size={14} /></button>
                </div>
                <button type="button" aria-label="Close question preview" onClick={() => setPreviewQuestion(null)}><X size={15} /></button>
              </div>
            </header>
            <div className="question-preview-scroll">
              <article className="question-preview-paper">
                <div className="question-preview-paper-heading"><strong>Q{questionNumber(previewQuestion)}</strong><span>{previewQuestion.coursePaper}{previewQuestion.year ? ` · ${previewQuestion.year}` : ''}</span></div>
                <QuestionPreviewContent question={previewQuestion} />
              </article>
            </div>
            <footer>
              <button className="secondary-action question-preview-original" type="button" onClick={() => { const paper = catalog?.papers.find((candidate) => candidate.id === previewQuestion.paperId); if (paper) void window.workbench.papers.open(paper.relativePath); }}>Open original PDF</button>
              <div className="question-preview-actions">
                <button className="secondary-action" type="button" onClick={() => openTopicEditor(previewQuestion)}><Tags size={13} />Edit topic</button>
                <button className="secondary-action" type="button" onClick={() => openSourceEditor(previewQuestion)}><Code2 size={13} />Edit question</button>
                <button className="primary-action" type="button" aria-pressed={isSelected({ kind: 'question', id: previewQuestion.id })} onClick={() => toggleQuestion(previewQuestion.id)}>{isSelected({ kind: 'question', id: previewQuestion.id }) ? <><Check size={13} />Selected</> : 'Select'}</button>
              </div>
            </footer>
          </section>
        </div>
      )}

      {topicEditorQuestion && (
        <div className="dialog-backdrop papers-topic-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingQuestionTopic) setTopicEditorQuestion(null); }}>
          <form className="papers-topic-dialog" onSubmit={(event) => { event.preventDefault(); void saveQuestionTopic(); }}>
            <header>
              <div><span>EDIT TOPIC</span><h2>Question {questionNumber(topicEditorQuestion)}</h2><p>{topicEditorQuestion.paperTitle}</p></div>
              <button type="button" aria-label="Close topic editor" disabled={savingQuestionTopic} onClick={() => setTopicEditorQuestion(null)}><X size={15} /></button>
            </header>
            <fieldset disabled={savingQuestionTopic}>
              <legend>Assign one {topicEditorQuestion.coursePaper} topic</legend>
              {editableQuestionTopics[topicEditorQuestion.coursePaper].map((topicName) => (
                <button className={topicDraft === topicName ? 'is-selected' : ''} type="button" key={topicName} onClick={() => setTopicDraft(topicName)}>
                  <span><Tags size={14} /></span><strong>{topicName}</strong><i>{topicDraft === topicName && <Check size={13} />}</i>
                </button>
              ))}
            </fieldset>
            {topicEditorError && <div className="new-project-error">{topicEditorError}</div>}
            <footer>
              <button className="secondary-action" type="button" disabled={savingQuestionTopic} onClick={() => setTopicEditorQuestion(null)}>Cancel</button>
              <button className="primary-action" type="submit" disabled={!topicDraft || savingQuestionTopic}>{savingQuestionTopic ? <><LoaderCircle size={13} />Saving…</> : 'Save topic'}</button>
            </footer>
          </form>
        </div>
      )}

      {sourceEditorQuestion && (
        <div className="dialog-backdrop papers-source-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingQuestionSource && !uploadingQuestionAssetId && !deletingQuestionAssetId) setSourceEditorQuestion(null); }}>
          <form className="papers-topic-dialog papers-source-dialog" onSubmit={(event) => { event.preventDefault(); void saveQuestionSource(); }}>
            <header>
              <div><span>EDIT QUESTION</span><h2>Question {questionNumber(sourceEditorQuestion)}</h2><p>{sourceEditorQuestion.paperTitle} · source and figures</p></div>
              <button type="button" aria-label="Close source editor" disabled={savingQuestionSource || Boolean(uploadingQuestionAssetId) || Boolean(deletingQuestionAssetId)} onClick={() => setSourceEditorQuestion(null)}><X size={15} /></button>
            </header>
            <div className="papers-source-workspace">
              <div>
                <label className="papers-source-editor">
                  <span>Question body LaTeX</span>
                  <textarea autoFocus spellCheck={false} value={sourceDraft} onChange={(event) => setSourceDraft(event.target.value)} disabled={savingQuestionSource} />
                </label>
                <p className="papers-source-help">Keep each <code>[[FIGURE:…]]</code> marker where its figure should appear. New uploads add their marker automatically.</p>
              </div>
              <section className="papers-figure-editor" aria-label="Question figures">
                <div className="papers-figure-editor-heading"><div><strong>Figures</strong><span>{sourceEditorQuestion.assets.length} attached</span></div><small>Changes save immediately</small></div>
                <div className="papers-figure-list">
                  {sourceEditorQuestion.assets.map((asset, index) => {
                    const uploading = uploadingQuestionAssetId === asset.id;
                    const deleting = deletingQuestionAssetId === asset.id;
                    const dragging = draggedQuestionAssetId === asset.id;
                    return (
                      <article
                        className={`papers-figure-card ${dragging ? 'is-dragging' : ''} ${deleting ? 'is-deleting' : ''}`}
                        key={asset.id}
                        onDragEnter={(event) => { event.preventDefault(); setDraggedQuestionAssetId(asset.id); }}
                        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
                        onDragLeave={() => setDraggedQuestionAssetId(null)}
                        onDrop={(event) => dropQuestionAsset(event, asset.id)}
                      >
                        <img src={`file://${encodeURI(asset.path)}?asset=${encodeURIComponent(asset.fileName)}`} alt={asset.description || `Figure ${index + 1}`} />
                        <div className="papers-figure-card-copy"><strong>Figure {index + 1}</strong><span>{asset.fileName}</span><small>{asset.width} × {asset.height}px</small></div>
                        <div className="papers-figure-card-actions">
                          <label className="papers-figure-replace">
                            {uploading ? <><LoaderCircle size={12} />Uploading…</> : <><ImagePlus size={12} />Replace</>}
                            <input type="file" accept="image/*" disabled={Boolean(uploadingQuestionAssetId) || Boolean(deletingQuestionAssetId)} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void uploadQuestionAsset(file, asset.id); }} />
                          </label>
                          <button className="papers-figure-delete" type="button" disabled={Boolean(uploadingQuestionAssetId) || Boolean(deletingQuestionAssetId)} onClick={() => void deleteQuestionAsset(asset.id, index + 1)}>
                            {deleting ? <><LoaderCircle size={12} />Deleting…</> : <><Trash2 size={12} />Delete</>}
                          </button>
                        </div>
                        <span className="papers-figure-drop-hint">Drop an image here to replace</span>
                      </article>
                    );
                  })}
                  <label
                    className={`papers-figure-add ${draggedQuestionAssetId === 'new' ? 'is-dragging' : ''}`}
                    onDragEnter={(event) => { event.preventDefault(); setDraggedQuestionAssetId('new'); }}
                    onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
                    onDragLeave={() => setDraggedQuestionAssetId(null)}
                    onDrop={(event) => dropQuestionAsset(event, null)}
                  >
                    {uploadingQuestionAssetId === 'new' ? <LoaderCircle size={17} /> : <ImagePlus size={17} />}
                    <strong>{uploadingQuestionAssetId === 'new' ? 'Uploading figure…' : 'Add figure'}</strong>
                    <span>Drop an image or click to choose</span>
                    <input type="file" accept="image/*" disabled={Boolean(uploadingQuestionAssetId) || Boolean(deletingQuestionAssetId)} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void uploadQuestionAsset(file, null); }} />
                  </label>
                </div>
              </section>
            </div>
            {questionAssetError && <div className="new-project-error">{questionAssetError}</div>}
            {sourceEditorError && <div className="new-project-error">{sourceEditorError}</div>}
            <footer>
              <button className="secondary-action" type="button" disabled={savingQuestionSource || Boolean(uploadingQuestionAssetId) || Boolean(deletingQuestionAssetId)} onClick={() => setSourceEditorQuestion(null)}>Cancel</button>
              <button className="primary-action" type="submit" disabled={!sourceDraft.trim() || savingQuestionSource || Boolean(uploadingQuestionAssetId) || Boolean(deletingQuestionAssetId)}>{savingQuestionSource ? <><LoaderCircle size={13} />Saving…</> : 'Save source'}</button>
            </footer>
          </form>
        </div>
      )}

      {exportDialogOpen && (
        <div className="dialog-backdrop papers-export-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setExportDialogOpen(false); }}>
          <form className="papers-export-dialog" onSubmit={(event) => { event.preventDefault(); void exportSelection(); }}>
            <header><div><span>EXPORT TO STUDIO</span><h2>Export questions</h2><p>Choose a destination and how question headers should appear.</p></div><button type="button" aria-label="Close export dialog" disabled={Boolean(busy)} onClick={() => setExportDialogOpen(false)}><X size={15} /></button></header>
            <span className="papers-export-section-label">Destination</span>
            <div className="papers-export-options">
              <button className={exportTarget === 'current' ? 'is-selected' : ''} type="button" disabled={!latex.project || Boolean(busy)} onClick={() => setExportTarget('current')}>
                <span><FileOutput size={16} /></span><div><strong>Current project</strong><small>{latex.project?.name ?? 'No Studio project open'}</small></div>{exportTarget === 'current' && latex.project && <Check size={14} />}
              </button>
              <button className={exportTarget === 'new' ? 'is-selected' : ''} type="button" disabled={Boolean(busy)} onClick={() => setExportTarget('new')}>
                <span><FolderPlus size={16} /></span><div><strong>New project</strong><small>Create a clean project for this selection</small></div>{exportTarget === 'new' && <Check size={14} />}
              </button>
            </div>
            {exportTarget === 'new' && <label className="papers-export-name"><span>Project name</span><input autoFocus value={newExportProjectName} onChange={(event) => setNewExportProjectName(event.target.value)} placeholder="Part IA question set" maxLength={80} /></label>}
            <span className="papers-export-section-label">Question formatting</span>
            <div className="papers-export-format-options">
              <button type="button" aria-pressed={exportOptions.autoNumberQuestions} onClick={() => setExportOptions((current) => ({ ...current, autoNumberQuestions: !current.autoNumberQuestions }))}>
                <span><ListOrdered size={15} /></span><div><strong>Automatic numbering</strong><small>Number inserted questions as Question 1, Question 2…</small></div><i>{exportOptions.autoNumberQuestions && <Check size={12} />}</i>
              </button>
              <button type="button" aria-pressed={exportOptions.showSourceCode} onClick={() => setExportOptions((current) => ({ ...current, showSourceCode: !current.showSourceCode }))}>
                <span><Code2 size={15} /></span><div><strong>Source code</strong><small>Show the original reference, for example 1P1 / 2025 / Q7.</small></div><i>{exportOptions.showSourceCode && <Check size={12} />}</i>
              </button>
              <button type="button" aria-pressed={exportOptions.showTopicTag} onClick={() => setExportOptions((current) => ({ ...current, showTopicTag: !current.showTopicTag }))}>
                <span><Tags size={15} /></span><div><strong>Topic tag</strong><small>Show the assigned topic above each question.</small></div><i>{exportOptions.showTopicTag && <Check size={12} />}</i>
              </button>
            </div>
            {exportDialogError && <div className="new-project-error">{exportDialogError}</div>}
            <footer><button className="secondary-action" type="button" disabled={Boolean(busy)} onClick={() => setExportDialogOpen(false)}>Cancel</button><button className="primary-action" type="submit" disabled={Boolean(busy) || (exportTarget === 'current' ? !latex.project : !newExportProjectName.trim())}>{busy === 'export' ? <><LoaderCircle size={13} />Exporting…</> : 'Export selection'}</button></footer>
          </form>
        </div>
      )}

      {apiSettingsOpen && (
        <div className="dialog-backdrop papers-ai-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingApiKey) setApiSettingsOpen(false); }}>
          <form className="papers-ai-dialog" onSubmit={(event) => { event.preventDefault(); void saveApiKey(); }}>
            <div className="papers-ai-dialog-heading"><span><Sparkles size={16} /></span><button type="button" aria-label="Close" onClick={() => setApiSettingsOpen(false)}><X size={14} /></button></div>
            <h2>AI fallback</h2>
            <p>Workbench indexes clear PDF text locally first, then uses high-resolution vision only for complex mathematics, figures, scans, or uncertain layouts.</p>
            <div className="papers-ai-model"><span>{aiStatus?.configured ? <ShieldCheck size={14} /> : <KeyRound size={14} />}</span><div><strong>{aiStatus?.configured ? 'Fallback key secured' : 'Optional fallback key'}</strong><small>{aiStatus?.model ?? 'gpt-5.6'} · macOS encrypted storage</small></div></div>
            <label><span>{aiStatus?.configured ? 'Replace API key' : 'OpenAI API key'}</span><input type="password" autoComplete="off" value={apiKeyDraft} onChange={(event) => setApiKeyDraft(event.target.value)} placeholder="Paste a newly created key" /></label>
            <small className="papers-ai-privacy">The key is encrypted by macOS and is never returned to the interface after saving.</small>
            {apiSettingsError && <div className="new-project-error">{apiSettingsError}</div>}
            <div className="papers-ai-dialog-actions">
              {aiStatus?.configured && <button className="quiet-danger-action" type="button" onClick={() => void clearApiKey()}>Remove key</button>}
              <span />
              <button className="secondary-action" type="button" onClick={() => setApiSettingsOpen(false)}>Cancel</button>
              <button className="primary-action" type="submit" disabled={!apiKeyDraft.trim() || savingApiKey}>{savingApiKey ? 'Securing…' : 'Save key'}</button>
            </div>
          </form>
        </div>
      )}

    </section>
  );
}

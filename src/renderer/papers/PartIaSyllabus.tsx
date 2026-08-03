import {
  BookOpenText,
  ExternalLink,
  Search,
  Tags,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  partIaSyllabus,
  partIaSyllabusTopicCount,
  type PartIAPaperCode,
  type SyllabusModule,
  syllabusModulesForPaper,
  syllabusTopicsForModule,
} from '../../shared/part-ia-syllabus';

const paperCodes: PartIAPaperCode[] = ['1P1', '1P2', '1P3', '1P4'];

const paperDescriptions: Record<PartIAPaperCode, string> = {
  '1P1': 'Mechanics · Vibrations · Thermofluids',
  '1P2': 'Structures · Materials',
  '1P3': 'Circuits · Electronics · Electromagnetics',
  '1P4': 'Mathematics · Computing',
};

function matchingModule(module: SyllabusModule, query: string): SyllabusModule | null {
  if (!query) return module;
  const moduleMatch = `${module.title} ${module.shortTitle}`.toLowerCase().includes(query);
  const sections = module.sections.flatMap((section) => {
    const sectionMatch = `${section.part ?? ''} ${section.title} ${section.note ?? ''}`.toLowerCase().includes(query);
    const groups = section.groups.flatMap((topicGroup) => {
      const groupMatch = topicGroup.title?.toLowerCase().includes(query);
      const topics = topicGroup.topics.filter((topic) => groupMatch || sectionMatch || moduleMatch
        || `${topic.code} ${topic.title}`.toLowerCase().includes(query));
      return topics.length ? [{ ...topicGroup, topics }] : [];
    });
    return groups.length ? [{ ...section, groups }] : [];
  });
  return sections.length ? { ...module, sections } : null;
}

export function PartIaSyllabus({ sidebarToggle }: { sidebarToggle?: React.ReactNode }) {
  const [paper, setPaper] = useState<PartIAPaperCode>('1P1');
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const modules = useMemo(
    () => syllabusModulesForPaper(paper).flatMap((module) => matchingModule(module, normalizedQuery) ?? []),
    [normalizedQuery, paper],
  );
  const visibleTopicCount = modules.reduce((count, module) => count + syllabusTopicsForModule(module).length, 0);

  const scrollToModule = (moduleId: string) => {
    document.getElementById(`syllabus-${moduleId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="papers-workspace syllabus-workspace">
      <header className="papers-titlebar drag-region">{sidebarToggle}<span>Part IA syllabus workspace</span></header>
      <main className="syllabus-main">
        <div className="syllabus-heading">
          <div>
            <span className="papers-eyebrow">Cambridge Engineering · Part IA</span>
            <h1>Syllabus</h1>
            <p>Content-only curriculum map for Tripos question classification.</p>
          </div>
          <div className="syllabus-heading-status">
            <small>10 modules · {partIaSyllabusTopicCount} detailed topics</small>
          </div>
        </div>

        <div className="syllabus-paper-grid" role="tablist" aria-label="Part IA paper">
          {paperCodes.map((code) => {
            const paperModules = syllabusModulesForPaper(code);
            const topicCount = paperModules.reduce((count, module) => count + syllabusTopicsForModule(module).length, 0);
            return (
              <button
                className={paper === code ? 'is-active' : ''}
                type="button"
                role="tab"
                aria-selected={paper === code}
                key={code}
                onClick={() => setPaper(code)}
              >
                <span>{code}</span>
                <strong>{paperDescriptions[code]}</strong>
                <small>{paperModules.length} {paperModules.length === 1 ? 'module' : 'modules'} · {topicCount} topics</small>
              </button>
            );
          })}
        </div>

        <div className="syllabus-toolbar">
          <label className="syllabus-search">
            <Search size={15} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${paper} topics or codes`} />
          </label>
          <span><Tags size={13} />{visibleTopicCount} visible topics</span>
        </div>

        <div className="syllabus-browser">
          <aside className="syllabus-module-index">
            <span>Modules in {paper}</span>
            {modules.map((module, index) => (
              <button type="button" key={module.id} onClick={() => scrollToModule(module.id)}>
                <em>{String(index + 1).padStart(2, '0')}</em>
                <span><strong>{module.shortTitle}</strong><small>{syllabusTopicsForModule(module).length} topics</small></span>
              </button>
            ))}
            <div className="syllabus-classification-note">
              <Tags size={14} />
              <p><strong>Classification-ready</strong><span>Each topic has a stable code used by the indexing pipeline.</span></p>
            </div>
          </aside>

          <div className="syllabus-module-list">
            {modules.map((module, moduleIndex) => {
              let previousPart = '';
              return (
                <article className="syllabus-module" id={`syllabus-${module.id}`} key={module.id}>
                  <header>
                    <div className="syllabus-module-number">{String(moduleIndex + 1).padStart(2, '0')}</div>
                    <div><span>{module.paper}</span><h2>{module.title}</h2><p>{module.sections.length} sections · {syllabusTopicsForModule(module).length} detailed topics</p></div>
                    <button type="button" onClick={() => void window.workbench.system.openExternal(module.sourceUrl)} title="Open the official Cambridge syllabus">
                      Source <ExternalLink size={12} />
                    </button>
                  </header>

                  <div className="syllabus-section-list">
                    {module.sections.map((section) => {
                      const showPart = Boolean(section.part && section.part !== previousPart);
                      if (section.part) previousPart = section.part;
                      return (
                        <section className="syllabus-section" key={section.id}>
                          {showPart && <div className="syllabus-part-divider"><span>{section.part}</span></div>}
                          <div className="syllabus-section-heading"><BookOpenText size={14} /><div><h3>{section.title}</h3>{section.note && <p>{section.note}</p>}</div></div>
                          {section.groups.map((topicGroup, groupIndex) => (
                            <div className="syllabus-topic-group" key={`${section.id}-${topicGroup.title ?? groupIndex}`}>
                              {topicGroup.title && <h4>{topicGroup.title}</h4>}
                              <div className="syllabus-topic-list">
                                {topicGroup.topics.map((topic) => (
                                  <div className="syllabus-topic" key={topic.id} title={`Classification ID: ${topic.id}`}>
                                    <code>{topic.code}</code><span>{topic.title}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </section>
                      );
                    })}
                  </div>
                </article>
              );
            })}
            {!modules.length && <div className="syllabus-empty"><Search size={22} /><strong>No matching syllabus topics</strong><span>Try another phrase, module name, or topic code.</span></div>}
          </div>
        </div>
      </main>
    </section>
  );
}

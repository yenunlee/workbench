import type { LatexFileNode } from '../../shared/latex-types';

type MonacoApi = typeof import('monaco-editor');

type ProjectSource = {
  path: string;
  contents: string;
};

type CommandSnippet = {
  label: string;
  insertText: string;
  detail: string;
};

const commandSnippets: CommandSnippet[] = [
  { label: 'documentclass', insertText: '\\documentclass[${1:11pt}]{${2:article}}', detail: 'Document class' },
  { label: 'usepackage', insertText: '\\usepackage[${1:options}]{${2:package}}', detail: 'Load a package' },
  { label: 'begin', insertText: '\\begin{${1:environment}}', detail: 'Choose an environment' },
  { label: 'section', insertText: '\\section{${1:Title}}', detail: 'Section heading' },
  { label: 'section*', insertText: '\\section*{${1:Title}}', detail: 'Unnumbered section' },
  { label: 'subsection', insertText: '\\subsection{${1:Title}}', detail: 'Subsection heading' },
  { label: 'subsubsection', insertText: '\\subsubsection{${1:Title}}', detail: 'Subsubsection heading' },
  { label: 'paragraph', insertText: '\\paragraph{${1:Title}} $0', detail: 'Paragraph heading' },
  { label: 'title', insertText: '\\title{${1:Document title}}', detail: 'Document title' },
  { label: 'author', insertText: '\\author{${1:Author}}', detail: 'Document author' },
  { label: 'date', insertText: '\\date{${1:\\today}}', detail: 'Document date' },
  { label: 'maketitle', insertText: '\\maketitle', detail: 'Render document title' },
  { label: 'textbf', insertText: '\\textbf{${1:text}}', detail: 'Bold text' },
  { label: 'textit', insertText: '\\textit{${1:text}}', detail: 'Italic text' },
  { label: 'emph', insertText: '\\emph{${1:text}}', detail: 'Emphasized text' },
  { label: 'underline', insertText: '\\underline{${1:text}}', detail: 'Underlined text' },
  { label: 'texttt', insertText: '\\texttt{${1:text}}', detail: 'Monospaced text' },
  { label: 'textsc', insertText: '\\textsc{${1:text}}', detail: 'Small caps' },
  { label: 'footnote', insertText: '\\footnote{${1:text}}', detail: 'Footnote' },
  { label: 'href', insertText: '\\href{${1:https://example.com}}{${2:text}}', detail: 'Hyperlink' },
  { label: 'url', insertText: '\\url{${1:https://example.com}}', detail: 'URL' },
  { label: 'item', insertText: '\\item ${1:text}', detail: 'List item' },
  { label: 'frac', insertText: '\\frac{${1:numerator}}{${2:denominator}}', detail: 'Fraction' },
  { label: 'dfrac', insertText: '\\dfrac{${1:numerator}}{${2:denominator}}', detail: 'Display-style fraction' },
  { label: 'sqrt', insertText: '\\sqrt{${1:value}}', detail: 'Square root' },
  { label: 'sum', insertText: '\\sum_{${1:i=1}}^{${2:n}} ${3:a_i}', detail: 'Summation' },
  { label: 'prod', insertText: '\\prod_{${1:i=1}}^{${2:n}} ${3:a_i}', detail: 'Product' },
  { label: 'int', insertText: '\\int_{${1:a}}^{${2:b}} ${3:f(x)}\\,\\mathrm{d}${4:x}', detail: 'Definite integral' },
  { label: 'lim', insertText: '\\lim_{${1:x \\to 0}} ${2:f(x)}', detail: 'Limit' },
  { label: 'partial', insertText: '\\frac{\\partial ${1:f}}{\\partial ${2:x}}', detail: 'Partial derivative' },
  { label: 'vec', insertText: '\\vec{${1:v}}', detail: 'Vector' },
  { label: 'hat', insertText: '\\hat{${1:x}}', detail: 'Hat accent' },
  { label: 'bar', insertText: '\\bar{${1:x}}', detail: 'Bar accent' },
  { label: 'overline', insertText: '\\overline{${1:expression}}', detail: 'Overline' },
  { label: 'mathbf', insertText: '\\mathbf{${1:x}}', detail: 'Bold math' },
  { label: 'mathrm', insertText: '\\mathrm{${1:text}}', detail: 'Roman math text' },
  { label: 'mathcal', insertText: '\\mathcal{${1:L}}', detail: 'Calligraphic math' },
  { label: 'mathbb', insertText: '\\mathbb{${1:R}}', detail: 'Blackboard bold' },
  { label: 'left', insertText: '\\left${1:(} ${2:expression} \\right${3:)}', detail: 'Automatically sized delimiters' },
  { label: 'text', insertText: '\\text{${1:text}}', detail: 'Text inside math' },
  { label: 'label', insertText: '\\label{${1:sec:key}}', detail: 'Cross-reference label' },
  { label: 'ref', insertText: '\\ref{${1:key}}', detail: 'Cross reference' },
  { label: 'eqref', insertText: '\\eqref{${1:eq:key}}', detail: 'Equation reference' },
  { label: 'pageref', insertText: '\\pageref{${1:key}}', detail: 'Page reference' },
  { label: 'cite', insertText: '\\cite{${1:key}}', detail: 'Citation' },
  { label: 'citep', insertText: '\\citep{${1:key}}', detail: 'Parenthetical citation' },
  { label: 'citet', insertText: '\\citet{${1:key}}', detail: 'Textual citation' },
  { label: 'includegraphics', insertText: '\\includegraphics[width=${1:0.8}\\textwidth]{${2:figures/file}}', detail: 'Insert an image' },
  { label: 'caption', insertText: '\\caption{${1:Caption}}', detail: 'Figure or table caption' },
  { label: 'input', insertText: '\\input{${1:sections/file}}', detail: 'Input another TeX file' },
  { label: 'include', insertText: '\\include{${1:chapters/file}}', detail: 'Include another TeX file' },
  { label: 'bibliography', insertText: '\\bibliography{${1:references}}', detail: 'Bibliography database' },
  { label: 'bibliographystyle', insertText: '\\bibliographystyle{${1:plain}}', detail: 'Bibliography style' },
  { label: 'hspace', insertText: '\\hspace{${1:1em}}', detail: 'Horizontal space' },
  { label: 'vspace', insertText: '\\vspace{${1:1em}}', detail: 'Vertical space' },
  { label: 'newpage', insertText: '\\newpage', detail: 'Page break' },
  { label: 'clearpage', insertText: '\\clearpage', detail: 'Flush floats and break page' },
];

const environments = [
  'document', 'itemize', 'enumerate', 'description', 'equation', 'equation*', 'align', 'align*',
  'gather', 'gather*', 'multline', 'multline*', 'split', 'cases', 'matrix', 'pmatrix', 'bmatrix',
  'vmatrix', 'Vmatrix', 'figure', 'figure*', 'table', 'table*', 'tabular', 'center', 'flushleft',
  'flushright', 'quote', 'quotation', 'verbatim', 'minipage', 'theorem', 'lemma', 'proposition',
  'corollary', 'definition', 'example', 'remark', 'proof', 'abstract',
] as const;

const packages = [
  ['amsmath', 'Advanced mathematics environments'], ['amssymb', 'Additional mathematical symbols'],
  ['mathtools', 'Extensions to amsmath'], ['geometry', 'Page dimensions and margins'],
  ['graphicx', 'Image inclusion'], ['hyperref', 'Links and PDF metadata'], ['cleveref', 'Smart cross-references'],
  ['booktabs', 'Professional tables'], ['array', 'Extended table columns'], ['tabularx', 'Flexible-width tables'],
  ['xcolor', 'Colour support'], ['tikz', 'Vector graphics'], ['pgfplots', 'Plots and data visualisation'],
  ['siunitx', 'Units and number formatting'], ['physics', 'Physics notation'], ['bm', 'Bold mathematical symbols'],
  ['microtype', 'Typographic refinements'], ['enumitem', 'Customisable lists'], ['caption', 'Caption styling'],
  ['subcaption', 'Subfigures and subtables'], ['float', 'Improved float placement'], ['listings', 'Source code listings'],
  ['minted', 'Pygments source highlighting'], ['biblatex', 'Modern bibliography management'],
  ['natbib', 'Author-year and numerical citations'], ['csquotes', 'Context-sensitive quotations'],
  ['fontspec', 'OpenType fonts with XeLaTeX/LuaLaTeX'], ['inputenc', 'Input encoding'],
  ['fontenc', 'Font encoding'], ['babel', 'Language support'], ['polyglossia', 'Multilingual XeLaTeX/LuaLaTeX'],
  ['fancyhdr', 'Headers and footers'], ['setspace', 'Line spacing'], ['parskip', 'Paragraph spacing'],
] as const;

const documentClasses = [
  ['article', 'Short documents and papers'], ['report', 'Long reports with chapters'],
  ['book', 'Books with front and back matter'], ['letter', 'Letters'], ['beamer', 'Presentation slides'],
  ['standalone', 'Standalone figures and diagrams'], ['memoir', 'Highly customisable books and reports'],
  ['scrartcl', 'KOMA-Script article'], ['scrreprt', 'KOMA-Script report'], ['scrbook', 'KOMA-Script book'],
] as const;

let projectFilePaths: string[] = [];
let sourceCache: { key: string; expiresAt: number; sources: ProjectSource[] } | null = null;

function flattenFiles(nodes: LatexFileNode[]): string[] {
  return nodes.flatMap((node) => node.type === 'directory' ? flattenFiles(node.children ?? []) : [node.path]);
}

export function setLatexCompletionProjectFiles(nodes: LatexFileNode[]) {
  projectFilePaths = flattenFiles(nodes);
  sourceCache = null;
}

async function readProjectSources() {
  const paths = projectFilePaths.filter((path) => /\.(?:tex|bib|sty|cls)$/i.test(path));
  const key = paths.join('\n');
  if (sourceCache?.key === key && sourceCache.expiresAt > Date.now()) return sourceCache.sources;
  const settled = await Promise.allSettled(paths.map(async (path) => ({
    path,
    contents: await window.workbench.latex.readFile(path),
  })));
  const sources = settled.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
  sourceCache = { key, expiresAt: Date.now() + 2500, sources };
  return sources;
}

function withoutComments(source: string) {
  return source.replace(/(^|[^\\])%.*$/gm, '$1');
}

function collectLabels(sources: ProjectSource[], currentSource: string) {
  const labels = new Set<string>();
  for (const source of [...sources.map((item) => item.contents), currentSource]) {
    const clean = withoutComments(source);
    for (const match of clean.matchAll(/\\label\s*\{([^{}]+)\}/g)) labels.add(match[1].trim());
  }
  return [...labels].filter(Boolean).sort();
}

function collectCitations(sources: ProjectSource[]) {
  const citations = new Set<string>();
  for (const { path, contents } of sources) {
    if (!path.toLowerCase().endsWith('.bib')) continue;
    for (const match of contents.matchAll(/@[a-zA-Z]+\s*\{\s*([^,\s]+)\s*,/g)) citations.add(match[1].trim());
  }
  return [...citations].filter(Boolean).sort();
}

function openEnvironmentStack(source: string) {
  const stack: string[] = [];
  const clean = withoutComments(source);
  for (const match of clean.matchAll(/\\(begin|end)\s*\{([^{}]+)\}/g)) {
    const [, action, environment] = match;
    if (action === 'begin') stack.push(environment);
    else {
      const index = stack.lastIndexOf(environment);
      if (index >= 0) stack.splice(index, 1);
    }
  }
  return stack.reverse();
}

function environmentInsertion(environment: string, indentation: string) {
  const close = `${indentation}\\end{${environment}}`;
  if (environment === 'itemize' || environment === 'enumerate') {
    return `}\n${indentation}\t\\item \${1:item}\n${indentation}\t$0\n${close}`;
  }
  if (environment === 'description') {
    return `}\n${indentation}\t\\item[\${1:Term}] \${2:description}\n${indentation}\t$0\n${close}`;
  }
  if (environment === 'figure' || environment === 'figure*') {
    return `}\n${indentation}\t\\centering\n${indentation}\t\\includegraphics[width=\${1:0.8}\\textwidth]{\${2:figures/file}}\n${indentation}\t\\caption{\${3:Caption}}\n${indentation}\t\\label{fig:\${4:key}}\n${close}`;
  }
  if (environment === 'table' || environment === 'table*') {
    return `}\n${indentation}\t\\centering\n${indentation}\t\\caption{\${1:Caption}}\n${indentation}\t\\label{tab:\${2:key}}\n${indentation}\t\\begin{tabular}{\${3:cc}}\n${indentation}\t\t\${4:A} & \${5:B} \\\\\n${indentation}\t\\end{tabular}\n${close}`;
  }
  if (environment === 'align' || environment === 'align*') {
    return `}\n${indentation}\t\${1:left} &= \${2:right} \\\\\n${indentation}\t$0\n${close}`;
  }
  if (environment === 'equation' || environment === 'equation*') {
    return `}\n${indentation}\t\${1:equation}\n${close}`;
  }
  if (environment === 'proof') return `}\n${indentation}\t\${1:Proof.}\n${close}`;
  return `}\n${indentation}\t$0\n${close}`;
}

export function registerLatexCompletionProvider(monacoApi: MonacoApi) {
  return monacoApi.languages.registerCompletionItemProvider('latex', {
    triggerCharacters: ['\\', '{', ','],
    async provideCompletionItems(model, position) {
      const line = model.getLineContent(position.lineNumber);
      const prefix = line.slice(0, position.column - 1);
      const currentSource = model.getValue();
      const nextCharacter = line[position.column - 1];
      const rangeFor = (fragment: string, consumeBrace = false) => new monacoApi.Range(
        position.lineNumber,
        position.column - fragment.length,
        position.lineNumber,
        position.column + (consumeBrace && nextCharacter === '}' ? 1 : 0),
      );
      const snippetRules = monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet;

      const environmentContext = prefix.match(/\\(begin|end)\{([^}]*)$/);
      if (environmentContext) {
        const [, action, fragment] = environmentContext;
        const range = rangeFor(fragment, true);
        const indentation = line.match(/^\s*/)?.[0] ?? '';
        const beforeCursor = model.getValueInRange(new monacoApi.Range(1, 1, position.lineNumber, position.column));
        const candidates = action === 'end'
          ? [...new Set([...openEnvironmentStack(beforeCursor), ...environments])]
          : [...environments];
        return {
          suggestions: candidates.map((environment, index) => ({
            label: environment,
            kind: monacoApi.languages.CompletionItemKind.Snippet,
            insertText: action === 'begin' ? `${environment}${environmentInsertion(environment, indentation)}` : `${environment}}`,
            insertTextRules: snippetRules,
            detail: action === 'begin' ? `Begin and close ${environment}` : `Close ${environment}`,
            documentation: action === 'begin' ? `Creates a complete \\begin{${environment}} … \\end{${environment}} block.` : undefined,
            sortText: action === 'end' && index < openEnvironmentStack(beforeCursor).length ? `0${index}` : `1${environment}`,
            range,
          })),
        };
      }

      const braceContext = prefix.match(/\\([a-zA-Z]+)(?:\[[^\]]*\])?\{([^}]*)$/);
      if (braceContext) {
        const [, command, value] = braceContext;
        const fragment = value.split(',').at(-1)?.trimStart() ?? '';
        const range = rangeFor(fragment, true);
        const closeBrace = '}';

        if (/^(?:cite|citep|citet|autocite|parencite|textcite)$/i.test(command)) {
          const sources = await readProjectSources();
          return { suggestions: collectCitations(sources).map((key) => ({
            label: key,
            kind: monacoApi.languages.CompletionItemKind.Reference,
            insertText: `${key}${closeBrace}`,
            detail: 'Bibliography entry',
            range,
          })) };
        }

        if (/^(?:ref|eqref|pageref|autoref|cref|Cref)$/.test(command)) {
          const sources = await readProjectSources();
          return { suggestions: collectLabels(sources, currentSource).map((label) => ({
            label,
            kind: monacoApi.languages.CompletionItemKind.Reference,
            insertText: `${label}${closeBrace}`,
            detail: 'Project label',
            range,
          })) };
        }

        if (command === 'usepackage') {
          return { suggestions: packages.map(([name, detail]) => ({
            label: name,
            kind: monacoApi.languages.CompletionItemKind.Module,
            insertText: `${name}${closeBrace}`,
            detail,
            range,
          })) };
        }

        if (command === 'documentclass') {
          return { suggestions: documentClasses.map(([name, detail]) => ({
            label: name,
            kind: monacoApi.languages.CompletionItemKind.Class,
            insertText: `${name}${closeBrace}`,
            detail,
            range,
          })) };
        }

        if (/^(?:input|include|subfile)$/.test(command)) {
          return { suggestions: projectFilePaths.filter((path) => path.endsWith('.tex')).map((path) => ({
            label: path,
            kind: monacoApi.languages.CompletionItemKind.File,
            insertText: `${path.replace(/\.tex$/i, '')}${closeBrace}`,
            detail: 'TeX source in this project',
            range,
          })) };
        }

        if (command === 'includegraphics') {
          return { suggestions: projectFilePaths.filter((path) => /\.(?:png|jpe?g|pdf|svg|webp)$/i.test(path)).map((path) => ({
            label: path,
            kind: monacoApi.languages.CompletionItemKind.File,
            insertText: `${path}${closeBrace}`,
            detail: 'Image in this project',
            range,
          })) };
        }
      }

      const command = prefix.match(/\\([a-zA-Z]*)$/);
      if (!command) return { suggestions: [] };
      const range = rangeFor(command[0]);
      return {
        suggestions: commandSnippets.map(({ label, insertText, detail }, index) => ({
          label: `\\${label}`,
          filterText: `\\${label}`,
          kind: monacoApi.languages.CompletionItemKind.Snippet,
          insertText,
          insertTextRules: snippetRules,
          detail,
          sortText: `${String(index).padStart(3, '0')}-${label}`,
          range,
        })),
      };
    },
  });
}

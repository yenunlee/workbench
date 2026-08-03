import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Code2 } from 'lucide-react';
import { Fragment, useMemo } from 'react';

type VisualBlock =
  | { type: 'heading'; level: 1 | 2; line: number; value: string }
  | { type: 'paragraph'; line: number; value: string; editable: boolean }
  | { type: 'equation'; startLine: number; endLine: number; value: string }
  | { type: 'source'; line: number; value: string };

function parseVisualBlocks(source: string): VisualBlock[] {
  const lines = source.split('\n');
  const blocks: VisualBlock[] = [];
  let inDocument = !source.includes('\\begin{document}');

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.includes('\\begin{document}')) {
      inDocument = true;
      continue;
    }
    if (line.includes('\\end{document}')) break;
    if (!inDocument || !line.trim() || line.trim() === '\\maketitle') continue;

    const section = line.match(/^\s*\\section\{(.+)\}\s*$/);
    const subsection = line.match(/^\s*\\subsection\{(.+)\}\s*$/);
    if (section || subsection) {
      blocks.push({
        type: 'heading',
        level: section ? 1 : 2,
        line: index,
        value: (section ?? subsection)![1],
      });
      continue;
    }

    if (/^\s*\\begin\{equation\*?\}/.test(line)) {
      const startLine = index;
      const equation: string[] = [];
      index += 1;
      while (index < lines.length && !/^\s*\\end\{equation\*?\}/.test(lines[index])) {
        equation.push(lines[index]);
        index += 1;
      }
      blocks.push({ type: 'equation', startLine, endLine: index, value: equation.join('\n').trim() });
      continue;
    }

    if (line.trim().startsWith('\\[')) {
      const startLine = index;
      const equation = [line.replace(/^\s*\\\[/, '')];
      while (index < lines.length && !lines[index].includes('\\]')) {
        index += 1;
        equation.push(lines[index]);
      }
      blocks.push({
        type: 'equation',
        startLine,
        endLine: index,
        value: equation.join('\n').replace(/\\\]\s*$/, '').trim(),
      });
      continue;
    }

    if (line.trim().startsWith('\\')) {
      if (!/^\s*\\(?:input|include|bibliography)/.test(line)) {
        blocks.push({ type: 'source', line: index, value: line.trim() });
      }
      continue;
    }

    blocks.push({
      type: 'paragraph',
      line: index,
      value: line.trim(),
      editable: !/[\\$]/.test(line),
    });
  }
  return blocks;
}

function replaceLine(source: string, line: number, value: string) {
  const lines = source.split('\n');
  lines[line] = value;
  return lines.join('\n');
}

function renderInlineLatex(value: string) {
  const segments = value.split(/(\$[^$]+\$)/g);
  return segments.map((segment, index) => {
    if (segment.startsWith('$') && segment.endsWith('$')) {
      return (
        <span
          key={`${segment}-${index}`}
          dangerouslySetInnerHTML={{
            __html: katex.renderToString(segment.slice(1, -1), { throwOnError: false }),
          }}
        />
      );
    }
    return <Fragment key={`${segment}-${index}`}>{segment}</Fragment>;
  });
}

export function VisualLatexEditor({
  source,
  onChange,
  onRequestSource,
}: {
  source: string;
  onChange: (source: string) => void;
  onRequestSource: (line: number) => void;
}) {
  const blocks = useMemo(() => parseVisualBlocks(source), [source]);
  const title = source.match(/\\title\{(.+)\}/)?.[1];
  const author = source.match(/\\author\{(.+)\}/)?.[1];

  return (
    <div className="visual-editor-scroll">
      <article className="visual-document">
        {(title || author) && (
          <header className="visual-title-block">
            {title && <h1>{title}</h1>}
            {author && <p>{author}</p>}
          </header>
        )}
        {blocks.map((block, index) => {
          if (block.type === 'heading') {
            const Heading = block.level === 1 ? 'h2' : 'h3';
            return (
              <Heading
                key={`${block.line}-${index}`}
                contentEditable
                suppressContentEditableWarning
                onBlur={(event) => {
                  const command = block.level === 1 ? 'section' : 'subsection';
                  onChange(replaceLine(source, block.line, `\\${command}{${event.currentTarget.textContent ?? ''}}`));
                }}
              >
                {block.value}
              </Heading>
            );
          }
          if (block.type === 'equation') {
            return (
              <button
                className="visual-equation"
                key={`${block.startLine}-${index}`}
                type="button"
                title="Open this equation in source"
                onDoubleClick={() => onRequestSource(block.startLine + 1)}
                dangerouslySetInnerHTML={{
                  __html: katex.renderToString(block.value, { displayMode: true, throwOnError: false }),
                }}
              />
            );
          }
          if (block.type === 'source') {
            return (
              <button
                className="visual-source-block"
                key={`${block.line}-${index}`}
                type="button"
                onDoubleClick={() => onRequestSource(block.line + 1)}
              >
                <Code2 size={13} />
                <code>{block.value}</code>
              </button>
            );
          }
          return (
            <p
              key={`${block.line}-${index}`}
              contentEditable={block.editable}
              suppressContentEditableWarning
              data-readonly={!block.editable || undefined}
              onBlur={(event) => {
                if (block.editable) onChange(replaceLine(source, block.line, event.currentTarget.textContent ?? ''));
              }}
              onDoubleClick={() => !block.editable && onRequestSource(block.line + 1)}
            >
              {renderInlineLatex(block.value)}
            </p>
          );
        })}
      </article>
    </div>
  );
}

import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { homedir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { app, safeStorage } from 'electron';

const applyChanges = process.argv.includes('--apply');
const userHome = homedir();
process.stdout.write('Starting secure Mathematics recategorization…\n');
app.setName('Workbench');
app.setPath('userData', path.join(userHome, 'Library', 'Application Support', 'Workbench'));
const archiveRoot = path.join(userHome, 'Documents', 'Workbench', 'Papers', 'Part IA');
const databaseFile = path.join(archiveRoot, 'papers.sqlite');
const secretFile = path.join(userHome, 'Library', 'Application Support', 'Workbench', 'secrets.json');
const model = 'gpt-5.6-sol';
const topics = [
  'Vectors',
  'Functions and complex numbers',
  'Ordinary differential equations',
  'Matrices',
  'Steps, impulses and linear-system response',
  'Fourier series',
  'Probability',
  'Functions of several variables',
  'Laplace transforms',
  'Computing',
];

const syllabus = `
Teaching order and scope:
1. Vectors — scalar/vector/triple products; vector geometry; lines and planes.
2. Functions and complex numbers — hyperbolic functions, Taylor series, limits/asymptotics, complex arithmetic and exponentials.
3. Ordinary differential equations — first/second-order ODEs and difference equations.
4. Matrices — transformations, inverse, rotations, symmetric/orthogonal matrices, eigenvalues and eigenvectors.
5. Steps, impulses and linear-system response — step/impulse response and convolution.
6. Fourier series — real/complex Fourier series, symmetry, convergence and filtering.
7. Probability — conditional probability, combinatorics, moments and distributions.
8. Functions of several variables — partial differentiation, chain rule, gradients, stationary values and multivariable Taylor expansion.
9. Laplace transforms — transform properties and solving initial-value ODEs by Laplace transforms.
10. Computing — programming, numerical representation, algorithms, complexity and data structures.
`;

function extractResponseText(payload) {
  if (payload.output_text) return payload.output_text;
  for (const item of payload.output ?? []) {
    for (const content of item.content ?? []) {
      if (content.type === 'output_text' && content.text) return content.text;
    }
  }
  throw new Error('The classification model returned no text.');
}

async function classifyBatch(apiKey, questions, batchNumber) {
  const prompt = `Classify each Cambridge Engineering Part IA 1P4 question into exactly one syllabus topic.

${syllabus}
Rules:
- Classify the principal learning objective being assessed, not every mathematical tool appearing in the solution.
- Respect learning sequence: when a later topic is genuinely assessed, it outranks its prerequisites. A gradient, partial-derivative, contour or stationary-point question is solely Functions of several variables even if vectors or matrices are used. A Laplace-transform solution is Laplace transforms rather than ODEs.
- Do not promote a question merely because later-topic notation appears incidentally. A vector-geometry question remains Vectors; an eigenvalue question remains Matrices.
- For a genuinely mixed multi-part question, choose the topic carrying the majority of marks or deepest reasoning.
- Choose Computing only when programming, algorithms, numerical representation or data structures are the principal task.
- Existing syllabus codes are fallible hints. Correct them from the question itself.
- Return every supplied id exactly once.

Questions:
${questions.map((question) => `\nID: ${question.id}\nPaper: 1P4 Tripos ${question.year} Q${question.label}\nExisting codes: ${question.syllabusCodes}\n${question.text}`).join('\n\n---\n')}`;

  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['classifications'],
    properties: {
      classifications: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'topic', 'reason'],
          properties: {
            id: { type: 'string' },
            topic: { type: 'string', enum: topics },
            reason: { type: 'string' },
          },
        },
      },
    },
  };

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      reasoning: { effort: 'medium' },
      input: [{ role: 'user', content: [{ type: 'input_text', text: prompt }] }],
      text: {
        verbosity: 'low',
        format: { type: 'json_schema', name: 'math_question_classification', strict: true, schema },
      },
    }),
    signal: AbortSignal.timeout(300_000),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message ?? `Batch ${batchNumber} failed (${response.status}).`);
  const result = JSON.parse(extractResponseText(payload).replace(/^```json\s*|```$/g, '').trim());
  const byId = new Map(result.classifications.map((item) => [item.id, item]));
  for (const question of questions) {
    if (!byId.has(question.id)) throw new Error(`Batch ${batchNumber} omitted ${question.id}.`);
  }
  return questions.map((question) => byId.get(question.id));
}

async function main() {
  await mkdir(archiveRoot, { recursive: true });
  const secret = JSON.parse(await readFile(secretFile, 'utf8'));
  if (!secret.openai) throw new Error('No OpenAI API key is configured in Workbench.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('macOS secure storage is unavailable.');
  const apiKey = safeStorage.decryptString(Buffer.from(secret.openai, 'base64'));

  const database = new DatabaseSync(databaseFile);
  const rows = database.prepare(`
  SELECT q.id, q.label, q.text, q.syllabus_codes_json, p.year
  FROM questions q
  JOIN papers p ON p.id = q.paper_id
  LEFT JOIN question_topic_overrides o ON o.question_id = q.id
  WHERE p.course_paper = '1P4'
    AND o.question_id IS NULL
    AND q.topics_json LIKE '%Mathematics%'
  ORDER BY p.year ASC, q.sort_order ASC
  `).all().map((row) => ({
    id: String(row.id),
    label: String(row.label),
    text: String(row.text),
    syllabusCodes: String(row.syllabus_codes_json),
    year: Number(row.year),
  }));
  database.close();

  const classifications = [];
  const batchSize = 12;
  for (let index = 0; index < rows.length; index += batchSize) {
    const batch = rows.slice(index, index + batchSize);
    const batchNumber = Math.floor(index / batchSize) + 1;
    process.stdout.write(`Classifying batch ${batchNumber}/${Math.ceil(rows.length / batchSize)} (${batch.length} questions)...\n`);
    classifications.push(...await classifyBatch(apiKey, batch, batchNumber));
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const reviewFile = path.join(archiveRoot, `math-recategorization-${stamp}.json`);
  await writeFile(reviewFile, `${JSON.stringify({ model, generatedAt: new Date().toISOString(), classifications }, null, 2)}\n`, 'utf8');

  if (applyChanges) {
    const backupFile = path.join(archiveRoot, `papers-before-math-recategorization-${stamp}.sqlite`);
    await copyFile(databaseFile, backupFile);
    const writableDatabase = new DatabaseSync(databaseFile);
    const insertOverride = writableDatabase.prepare(`
    INSERT INTO question_topic_overrides (question_id, topics_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(question_id) DO UPDATE SET
      topics_json = excluded.topics_json,
      updated_at = excluded.updated_at
    `);
    writableDatabase.exec('BEGIN');
    try {
      const updatedAt = Date.now();
      for (const classification of classifications) {
        insertOverride.run(classification.id, JSON.stringify([classification.topic]), updatedAt);
      }
      writableDatabase.exec('COMMIT');
    } catch (error) {
      writableDatabase.exec('ROLLBACK');
      throw error;
    } finally {
      writableDatabase.close();
    }
    process.stdout.write(`Applied ${classifications.length} classifications.\nBackup: ${backupFile}\n`);
  }

  process.stdout.write(`Review log: ${reviewFile}\n`);
}

app.whenReady()
  .then(main)
  .then(() => app.quit())
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    app.exit(1);
  });

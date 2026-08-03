import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const SITE_URL = 'https://camcribs.com/ia';
const STATIC_ROOT = 'https://cribs-static.pages.dev';
const destinationRoot = process.env.WORKBENCH_PAPERS_DIR
  ? path.resolve(process.env.WORKBENCH_PAPERS_DIR)
  : path.join(os.homedir(), 'Documents', 'Workbench', 'Papers', 'Part IA');

const subjectLabels = {
  mechanics: 'Mechanics',
  mech_vib: 'Mechanical vibrations',
  thermo: 'Thermodynamics',
  structures: 'Structures',
  materials: 'Materials',
  physical_principles_electronics: 'Physical principles of electronics',
  analysis_of_circuits: 'Analysis of circuits',
  ac_power: 'AC power',
  electromag: 'Electromagnetism',
  digital: 'Digital electronics',
  maths: 'Mathematics',
  computing: 'Computing',
};

function safeSegment(value) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-|-$/g, '');
}

async function fetchText(url) {
  const response = await fetch(url, { headers: { 'user-agent': 'Workbench/0.4 local academic archive' } });
  if (!response.ok) throw new Error(`Unable to fetch ${url}: ${response.status}`);
  return response.text();
}

function extractJsonParsePayload(source, moduleId) {
  const marker = `${moduleId}:function(e){"use strict";e.exports=JSON.parse('`;
  const start = source.indexOf(marker);
  if (start < 0) return null;
  const payloadStart = start + marker.length;
  let escaped = false;
  for (let index = payloadStart; index < source.length; index += 1) {
    const character = source[index];
    if (character === "'" && !escaped && source.slice(index, index + 3) === "')}" ) {
      return source.slice(payloadStart, index);
    }
    escaped = character === '\\' && !escaped;
    if (character !== '\\') escaped = false;
  }
  return null;
}

async function loadPartIaCatalog() {
  const html = await fetchText(SITE_URL);
  const scriptPaths = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((match) => match[1]);
  for (const scriptPath of scriptPaths) {
    const source = await fetchText(new URL(scriptPath, SITE_URL).href);
    const payload = extractJsonParsePayload(source, '13803');
    if (!payload) continue;
    const parsed = JSON.parse(payload);
    if (parsed?.IA?.examples_papers && parsed?.IA?.tripos) return parsed.IA;
  }
  throw new Error('CamCrribs Part IA catalog data was not found in the current site build.');
}

function buildRecords(catalog) {
  const records = [];
  for (const [coursePaper, subjects] of Object.entries(catalog.examples_papers)) {
    for (const [subjectKey, papers] of Object.entries(subjects)) {
      for (const [paperNumber] of papers) {
        const paddedNumber = paperNumber.length === 1 ? `0${paperNumber}` : paperNumber;
        const fileName = `EP${paddedNumber}.pdf`;
        const subject = subjectLabels[subjectKey] ?? subjectKey.replaceAll('_', ' ');
        const relativePath = path.join('Practice', coursePaper, safeSegment(subjectKey), fileName);
        records.push({
          id: `practice-${coursePaper}-${subjectKey}-${paperNumber}`,
          kind: 'practice',
          coursePaper,
          subjectKey,
          subject,
          number: Number(paperNumber),
          title: `${subject} - Paper ${paperNumber}`,
          sourceUrl: `${STATIC_ROOT}/IA/examples/${subjectKey}/${fileName}`,
          relativePath,
        });
      }
    }
  }

  for (const [coursePaper, papers] of Object.entries(catalog.tripos)) {
    for (const [year] of papers) {
      const fileName = `QP_${year}.pdf`;
      const relativePath = path.join('Tripos', coursePaper, fileName);
      records.push({
        id: `tripos-${coursePaper}-${year}`,
        kind: 'tripos',
        coursePaper,
        subjectKey: coursePaper,
        subject: `${coursePaper} Tripos`,
        year: Number(year),
        title: `${coursePaper} Tripos ${year}`,
        sourceUrl: `${STATIC_ROOT}/IA/tripos/${coursePaper}/${fileName}`,
        relativePath,
      });
    }
  }
  return records;
}

async function downloadPaper(record) {
  const destination = path.join(destinationRoot, record.relativePath);
  try {
    const stats = await fs.stat(destination);
    if (stats.size > 1000) return { ...record, downloaded: true, size: stats.size };
  } catch {
    // Download missing files below.
  }

  const response = await fetch(record.sourceUrl, { headers: { 'user-agent': 'Workbench/0.4 local academic archive' } });
  if (!response.ok) throw new Error(`${record.title}: ${response.status}`);
  const contents = Buffer.from(await response.arrayBuffer());
  if (contents.subarray(0, 4).toString('ascii') !== '%PDF') throw new Error(`${record.title}: source was not a PDF`);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, contents);
  return { ...record, downloaded: true, size: contents.length };
}

async function mapConcurrent(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  let finished = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index]);
      finished += 1;
      if (finished % 10 === 0 || finished === items.length) {
        console.log(`Downloaded ${finished}/${items.length}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

await fs.mkdir(destinationRoot, { recursive: true });
const liveCatalog = await loadPartIaCatalog();
const records = buildRecords(liveCatalog);
console.log(`CamCrribs Part IA: ${records.length} question papers (${records.filter((paper) => paper.kind === 'practice').length} practice, ${records.filter((paper) => paper.kind === 'tripos').length} Tripos).`);
const papers = await mapConcurrent(records, 6, downloadPaper);
const manifest = {
  schemaVersion: 1,
  source: SITE_URL,
  syncedAt: Date.now(),
  root: destinationRoot,
  papers,
};
await fs.writeFile(path.join(destinationRoot, 'catalog.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Catalog saved to ${path.join(destinationRoot, 'catalog.json')}`);

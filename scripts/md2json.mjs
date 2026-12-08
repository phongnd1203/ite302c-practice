// Usage: pnpm convert <file.md> [out.json]  → mặc định ghi vào src/exams/<tên-file>.json
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { parseMarkdown } from '../src/lib.js';

const [input, out] = process.argv.slice(2);
if (!input) {
  console.error('Usage: pnpm convert <file.md> [out.json]');
  process.exit(1);
}

const md = readFileSync(input, 'utf8');
const id = basename(input, extname(input)).toLowerCase().replace(/[^a-z0-9]+/g, '-');
const exam = parseMarkdown(md, id);
const headers = (md.match(/^### /gm) || []).length;
if (headers !== exam.questions.length) {
  console.warn(`⚠ Có ${headers} tiêu đề câu hỏi nhưng chỉ đọc được ${exam.questions.length} câu hợp lệ.`);
}

const dest = out ?? join(import.meta.dirname, '../src/exams', `${id}.json`);
writeFileSync(dest, JSON.stringify(exam, null, 2) + '\n');
console.log(`${exam.questions.length} câu → ${dest}`);

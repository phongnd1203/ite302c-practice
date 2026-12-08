import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parseMarkdown, validateExam, isCorrect, score10 } from './lib.js';

const md = [
  '# Đề mẫu',
  '',
  '### Câu 1',
  'Pick one?',
  '',
  '- A. one',
  '- B. two',
  '',
  '**Đáp án: B**',
  '',
  '### Câu 2',
  'Pick two? (Select two.)',
  '- A. a',
  '- B. b',
  '- C. c',
  '**Đáp án: CA**',
  '',
  '### Câu 3',
  'Broken: answer not in options',
  '- A. a',
  '- B. b',
  '**Đáp án: D**',
].join('\r\n');

test('parseMarkdown reads single/multi answers, CRLF, and drops invalid questions', () => {
  const exam = parseMarkdown(md, 'mau');
  assert.equal(exam.title, 'Đề mẫu');
  assert.equal(exam.questions.length, 2);
  assert.deepEqual(exam.questions[0], {
    id: 1, text: 'Pick one?', answer: ['B'],
    options: [{ key: 'A', text: 'one' }, { key: 'B', text: 'two' }],
  });
  assert.deepEqual(exam.questions[1].answer, ['A', 'C']);
});

test('isCorrect ignores order and rejects partial answers', () => {
  assert.ok(isCorrect(['C', 'A'], ['A', 'C']));
  assert.ok(!isCorrect(['A'], ['A', 'C']));
  assert.ok(!isCorrect(['A', 'B'], ['A', 'C']));
  assert.ok(!isCorrect([], ['A']));
});

test('score10 rounds to one decimal', () => {
  assert.equal(score10(59, 60), 9.8);
  assert.equal(score10(0, 0), 0);
});

test('validateExam rejects garbage and strips bad questions', () => {
  assert.throws(() => validateExam({}));
  assert.throws(() => validateExam({ title: 'x', questions: [{ text: 'q' }] }));
  const ok = validateExam({ title: 'x', questions: [parseMarkdown(md, 'm').questions[0], { text: 'bad' }], extra: 1 });
  assert.equal(ok.questions.length, 1);
  assert.equal(ok.extra, undefined);
});

test('every bundled exam in src/exams is valid', () => {
  const dir = new URL('./exams/', import.meta.url);
  const files = readdirSync(dir).filter(f => f.endsWith('.json'));
  assert.ok(files.length > 0);
  for (const f of files) {
    const data = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.equal(validateExam(data).questions.length, data.questions.length, f);
    assert.equal(new Set(data.questions.map(q => q.id)).size, data.questions.length, `${f}: duplicate ids`);
  }
});

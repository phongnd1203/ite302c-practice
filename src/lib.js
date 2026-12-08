// Pure exam logic shared by the app, the md→json script and the tests.

export const LETTERS = 'ABCDEFGHIJ';

// Parses the "### Câu N / - A. ... / **Đáp án: AB**" markdown format.
export function parseMarkdown(md, id) {
  md = md.replace(/\r\n?/g, '\n');
  const title = md.match(/^# (.+)$/m)?.[1].trim() || id;
  const questions = md.split(/^### .*$/m).slice(1).map((block, n) => {
    const options = [], text = [];
    let answer = '';
    for (const line of block.split('\n')) {
      let m;
      if ((m = line.match(/^- ([A-Z])\.\s*(.*)$/))) options.push({ key: m[1], text: m[2].trim() });
      else if ((m = line.match(/^\*\*Đáp án:\s*([A-Z]+)\s*\*\*/))) answer = m[1];
      else if (line.trim()) text.push(line.trim());
    }
    return { id: n + 1, text: text.join('\n'), options, answer: [...new Set(answer)].sort() };
  }).filter(isValidQuestion);
  return { id, title, questions };
}

function isValidQuestion(q) {
  return typeof q?.text === 'string' && q.text !== ''
    && Array.isArray(q.options) && q.options.length >= 2
    && q.options.every(o => typeof o?.key === 'string' && typeof o.text === 'string')
    && Array.isArray(q.answer) && q.answer.length > 0
    && q.answer.every(k => q.options.some(o => o.key === k));
}

// Validates a user-supplied JSON exam; keeps only well-formed questions and known fields.
export function validateExam(data) {
  if (typeof data?.title !== 'string' || !Array.isArray(data.questions)) {
    throw new Error('File JSON không đúng định dạng đề (cần "title" và "questions").');
  }
  const questions = data.questions
    .map((q, n) => ({ id: q?.id ?? n + 1, text: q?.text, options: q?.options, answer: q?.answer }))
    .filter(isValidQuestion);
  if (!questions.length) throw new Error('Không có câu hỏi hợp lệ.');
  return { id: data.id, title: data.title, questions };
}

export const isCorrect = (picked, answer) =>
  picked.length === answer.length && answer.every(k => picked.includes(k));

export const score10 = (correct, total) => (total ? Math.round((correct / total) * 100) / 10 : 0);

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

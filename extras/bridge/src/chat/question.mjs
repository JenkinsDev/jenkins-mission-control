// Questions agents ask, in the one form the phone shows.

/** The questions in a tool's input, or null when it holds none. */
export function readQuestions(input) {
  const list = Array.isArray(input?.questions) ? input.questions : [];
  if (list.length === 0) return null;
  const questions = list.map((entry, index) => ({
    id: String(entry?.id ?? index),
    header: typeof entry?.header === 'string' ? entry.header : '',
    text: String(entry?.question ?? entry?.title ?? ''),
    multi: Boolean(entry?.multiSelect ?? entry?.multiple),
    options: (Array.isArray(entry?.options) ? entry.options : []).map((option) => {
      const label = String((typeof option === 'string' ? option : option?.label) ?? '');
      const description = String(option?.description ?? '');
      return { label, description: description === label ? '' : description };
    }),
  }));
  return { questions, answers: {} };
}

/** An answer as recorded. Several ticked options can arrive as one line of text. */
export function readAnswer(value, question) {
  if (Array.isArray(value)) return question.multi ? value.map(String) : value.map(String).join(', ');
  const text = String(value);
  if (!question.multi) return text;
  const labels = question.options.map((option) => option.label);
  if (labels.includes(text)) return [text];
  const parts = text.split(', ');
  return parts.every((part) => labels.includes(part)) ? parts : text;
}

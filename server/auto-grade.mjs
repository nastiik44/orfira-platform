// Только полностью ключованные тесты с одним правильным вариантом.
export function canAutoGrade(questions) {
  return Array.isArray(questions) && questions.length > 0 && questions.every(q =>
    q?.type === 'Тест' && typeof q.title === 'string' && q.title.trim() &&
    Array.isArray(q.options) && q.options.length >= 2 && q.options.every(o => typeof o === 'string' && o.trim()) &&
    new Set(q.options.map(o => o.trim())).size === q.options.length &&
    Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length);
}
// Валидация при сдаче не вычисляет результат и не выставляет оценку.
export function validateQuizAnswers(questions, answers) {
  if (!canAutoGrade(questions)) return false;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers) || Object.keys(answers).length !== questions.length || !questions.every((q,i) =>
    Object.hasOwn(answers,String(i)) && Number.isInteger(answers[i]) && answers[i]>=0 && answers[i]<q.options.length)) {
    throw new RangeError('Выберите один вариант ответа в каждом вопросе теста.');
  }
  return true;
}
// Вызывается только при проверке преподавателем. Никакой шкалы оценок.
export function gradeQuiz(questions, answers) {
  if (!validateQuizAnswers(questions, answers)) return null;
  const items = questions.map((q,i)=>({index:i, selectedIndex:answers[i], correctIndex:q.correctIndex, correct:answers[i]===q.correctIndex}));
  const correct = items.filter(item=>item.correct).length;
  return {correct,total:items.length,items};
}

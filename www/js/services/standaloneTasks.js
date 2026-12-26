/** Tarefas avulsas e recorrentes (fora de rotina): regras de "vale hoje" e "feita hoje". */
export function isStandaloneTaskDoneToday(task, today) {
  if (!task) return false;
  if (task.recurrence === 'daily' || task.recurrence === 'weekdays') {
    return task.completedDate === today;
  }
  return !!task.done;
}

export function isStandaloneTaskActiveToday(task, dayKey, today) {
  if (!task) return false;
  const rec = task.recurrence || 'once';
  if (rec === 'daily') return true;
  if (rec === 'weekdays') return Array.isArray(task.days) && task.days.includes(dayKey);
  if (rec === 'today') return task.onlyDate === today;
  // 'once': fica ativa até concluir; se concluída hoje, aparece no olhinho
  if (!task.done) return true;
  return task.completedDate === today;
}

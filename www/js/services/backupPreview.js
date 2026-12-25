/**
 * Validação e resumo de um backup .json antes de importar (funções puras).
 * Mostra ao usuário o que o arquivo contém em comparação com os dados atuais,
 * para que um arquivo errado ou antigo não substitua tudo às cegas.
 */

const KNOWN_KEYS = ['version', 'routines', 'diet', 'diary', 'projects', 'tracker', 'healthGroups', 'courses', 'vida', 'inbox'];

/** Retorna { ok: true } ou { ok: false, reason }. */
export function validateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, reason: 'O arquivo não contém um objeto de dados.' };
  }
  const found = KNOWN_KEYS.filter((k) => k in data);
  if (found.length < 3) {
    return { ok: false, reason: 'Este arquivo não parece um backup do HollowOS.' };
  }
  if ('routines' in data && !Array.isArray(data.routines)) {
    return { ok: false, reason: 'Backup corrompido: rotinas em formato inválido.' };
  }
  return { ok: true };
}

const len = (v) => (Array.isArray(v) ? v.length : 0);

function countImages(node) {
  if (typeof node === 'string') return node.startsWith('data:image/') ? 1 : 0;
  if (!node || typeof node !== 'object') return 0;
  return Object.values(node).reduce((sum, v) => sum + countImages(v), 0);
}

/** Linhas { label, value } com as contagens principais de um estado. */
export function summarizeData(data) {
  const routines = Array.isArray(data?.routines) ? data.routines : [];
  return [
    { label: 'Rotinas', value: routines.length },
    { label: 'Tarefas nas rotinas', value: routines.reduce((s, r) => s + len(r?.tasks), 0) },
    { label: 'Tarefas avulsas', value: len(data?.standaloneTasks) },
    { label: 'Entradas nos Cadernos', value: len(data?.diary) },
    { label: 'Projetos', value: len(data?.projects) },
    { label: 'Cursos', value: len(data?.courses) },
    { label: 'Itens de saúde', value: (Array.isArray(data?.healthGroups) ? data.healthGroups : []).reduce((s, g) => s + len(g?.items), 0) },
    { label: 'Pratos', value: len(data?.diet?.combos) },
    { label: 'Eventos', value: len(data?.vida?.events) },
    { label: 'Dias de histórico', value: Object.keys(data?.tracker?.history || {}).length },
    { label: 'Imagens', value: countImages(data) }
  ];
}

/** Data da última alteração registrada no arquivo (ISO) ou ''. */
export function backupDate(data) {
  return String(data?.dataUpdatedAt || data?.updatedAt || '');
}

/**
 * Compara backup x atual. `losing` lista o que o atual tem a mais
 * (vai sumir se importar), para destacar no aviso.
 */
export function compareWithCurrent(backup, current) {
  const a = summarizeData(backup);
  const b = summarizeData(current);
  const rows = a.map((row, i) => ({ label: row.label, backup: row.value, current: b[i].value }));
  const losing = rows.filter((r) => r.current > r.backup && r.label !== 'Imagens');
  return { rows, losing };
}

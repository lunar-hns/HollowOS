/**
 * As 8 áreas do painel da tela inicial. Todo item do dia cai em uma só, e toda seção do app
 * tem atalho em uma delas: nada fica sem lugar.
 */
const vida = (sub, label, ico) => ({ id: sub, label, ico, attrs: `data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="${sub}"` });
const tab = (id, label, ico) => ({ id: `tab${id}`, label, ico, attrs: `data-action="switch-tab" data-tab="${id}"` });

export const AREAS = [
  { id: 'rotinas', label: 'Rotinas', ico: 'sun', tone: 'amber', links: [] },
  { id: 'habitos', label: 'Hábitos', ico: 'sparkles', tone: 'lime', links: [vida('bemestar', 'Bem-estar', 'activity'), vida('conquistas', 'Conquistas', 'trophy'), vida('dados', 'Dados', 'layers')] },
  { id: 'tarefas', label: 'Tarefas', ico: 'check', tone: 'emerald', links: [vida('agenda', 'Agenda', 'clock'), vida('eventos', 'Eventos', 'calendar'), vida('listas', 'Listas', 'check'), vida('metas', 'Metas', 'target')] },
  { id: 'corpo', label: 'Corpo', ico: 'heart', tone: 'rose', links: [tab('09', 'Corpo', 'heart'), vida('saude', 'Saúde', 'heart'), tab('04', 'Treino', 'dumbbell'), vida('autocuidado', 'Autocuidado', 'sparkles'), tab('08', 'Mente', 'compass')] },
  { id: 'comida', label: 'Comida', ico: 'utensils', tone: 'orange', links: [tab('02', 'Dieta', 'utensils')] },
  { id: 'foco', label: 'Foco', ico: 'target', tone: 'sky', links: [tab('03', 'Estudos', 'book'), tab('06', 'Projetos', 'folder'), tab('05', 'Cadernos', 'notebook'), vida('carreira', 'Carreira', 'briefcase')] },
  { id: 'casa', label: 'Casa', ico: 'home', tone: 'violet', links: [vida('casa', 'Casa', 'home'), vida('dinheiro', 'Dinheiro', 'wallet'), vida('pet', 'Pet', 'paw'), vida('documentos', 'Documentos', 'folder')] },
  { id: 'lazer', label: 'Pessoas', ico: 'users', tone: 'pink', links: [vida('relacoes', 'Relações', 'users'), vida('viagens', 'Viagens', 'plane'), vida('biblioteca', 'Biblioteca', 'book'), vida('noticias', 'Notícias', 'globe'), vida('eu', 'Eu', 'user')] }
];
export const areaById = (id) => AREAS.find((a) => a.id === id) || null;

const GROUP_AREA = {
  Rotinas: 'rotinas', 'Hábitos': 'habitos', Tarefas: 'tarefas', Treino: 'corpo', 'Remédios': 'corpo', Cuidados: 'corpo', 'Água e sono': 'corpo',
  Dieta: 'comida', Estudos: 'foco', Hobby: 'foco', 'Notícias': 'lazer'
};
const MOD_AREA = {
  saude: 'corpo', autocuidado: 'corpo', estudos: 'foco', carreira: 'foco', casa: 'casa', dinheiro: 'casa', pet: 'casa',
  relacoes: 'lazer', viagens: 'lazer', biblioteca: 'lazer', eu: 'lazer', conquistas: 'habitos'
};
/** Área de um item de dayItems(); módulo desconhecido cai em Tarefas. */
export const areaOf = (item) => item.area || (item.mod ? MOD_AREA[item.mod] : GROUP_AREA[item.group]) || 'tarefas';

/** { [id]: { total, done, left, late, pct } } */
export function areaStats(items) {
  const out = Object.fromEntries(AREAS.map((a) => [a.id, { total: 0, done: 0, left: 0, sum: 0, pct: 0 }]));
  items.forEach((i) => {
    const s = out[areaOf(i)];
    s.total += 1;
    s.sum += i.done ? 1 : Math.max(0, Math.min(1, Number(i.part) || 0));
    if (i.done) s.done += 1; else s.left += 1;
  });
  Object.values(out).forEach((s) => { s.pct = s.total ? Math.round((s.sum / s.total) * 100) : 0; });
  return out;
}

/**
 * Preencher aos poucos: uma pergunta por vez, resposta em toques, dados no lugar certo de cada seção.
 * "Depois" traz a pergunta de volta outro dia; "Não uso" encerra e esconde a seção (dá para voltar no lápis da Vida).
 */
import { state, saveState } from '../state.js';
import { esc, toast, toastUndo, todayISO, uid } from '../utils.js';
import { closeModal, openModal } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { modData, modView } from '../services/registry.js';
import { editableHabits, habitList } from '../services/habits.js';
import { BASE_HABITS } from '../services/wellness.js';
import { addDays } from '../services/lifeModel.js';
import { ROUTINE_MODELS, buildRoutine, modelMinutes } from '../services/models/rotinas.js';
import { CHORE_MODELS, modelChores } from '../services/models/casa.js';
import { CARE_MODELS, SPECIES } from '../services/models/pet.js';
import { TURN_MODELS } from '../services/models/autocuidado.js';
import { defaultUnit } from '../services/models/biblioteca.js';
import { parseMoney } from '../services/models/dinheiro.js';
import { PLAN_TEMPLATES } from '../services/models/evolucao.js';
import { AUTOFILL_STYLES, autofillWeek } from './dietaPlanner.js';
import { byId, val } from './formKit.js';
import { useWorkoutPlan } from './treino.js';

const DEFAULTS = { done: [], later: {}, hideUntil: '' };
const fillView = () => modView('preencher', DEFAULTS);
const fillData = () => modData('preencher', DEFAULTS);

/* Respostas da pergunta aberta: { picks: Set, extra: {} } */
let answer = null;
let queue = [];
let at = 0;

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const text = (id, placeholder, attrs = '') => `<input class="input" id="${id}" placeholder="${placeholder}" ${attrs}>`;
const when = (id, label) => `<label class="fill-date"><span class="tiny muted">${label}</span><input class="input" type="date" id="${id}"></label>`;

const HABIT_IDEAS = [...BASE_HABITS, { label: 'Ler 5 minutos', ico: 'book' }, { label: 'Alongar', ico: 'activity' }, { label: 'Arrumar a cama', ico: 'home' }, { label: 'Caminhar', ico: 'trees' }, { label: 'Escrever 3 linhas', ico: 'notebook' }, { label: 'Dormir no horário', ico: 'moon' }];
const BILLS = [['Aluguel', 5, 'Moradia'], ['Luz', 10, 'Moradia'], ['Água', 10, 'Moradia'], ['Internet', 15, 'Moradia'], ['Celular', 15, 'Serviços'], ['Cartão', 10, 'Cartão'], ['Streaming', 20, 'Entretenimento'], ['Academia', 5, 'Saúde']];
const GOALS = [
  { title: 'Guardar dinheiro', area: 'Dinheiro', unit: 'R$', target: 1000, step: 50 }, { title: 'Ler 12 livros', area: 'Estudos', unit: 'livros', target: 12, step: 1 },
  { title: 'Treinar 100 vezes', area: 'Saúde', unit: 'treinos', target: 100, step: 1 }, { title: 'Aprender um idioma', area: 'Estudos', steps: ['Escolher um curso', '10 min por dia', 'Primeira conversa'] },
  { title: 'Tirar a CNH', area: 'Pessoal', steps: ['Escolher autoescola', 'Exames', 'Aulas teóricas', 'Aulas práticas', 'Prova'] }, { title: 'Trocar de emprego', area: 'Trabalho', steps: ['Atualizar currículo', 'Listar 10 vagas', 'Enviar 3 por semana'] }
];
const COURSES = [
  ['ENEM', 'Vestibular', 'blueprint', ['Matemática', 'Linguagens', 'Ciências da natureza', 'Ciências humanas', 'Redação']], ['Concurso', 'Concurso', 'emerald', ['Português', 'Raciocínio lógico', 'Informática', 'Conhecimentos específicos']],
  ['Inglês', 'Idioma', 'rose', ['Vocabulário', 'Escuta', 'Conversação']], ['Programação', 'Carreira', 'violet', ['Lógica', 'Fundamentos', 'Projeto prático']],
  ['Faculdade', 'Graduação', 'amber', ['Matéria 1', 'Matéria 2', 'Trabalho']], ['Desenho', 'Criativo', 'cream', ['Traço', 'Perspectiva', 'Cor']]
];
const PROJECTS = [
  ['Organizar a casa', 'emerald', [['Começar pequeno', ['Uma gaveta', 'Uma prateleira']], ['Um cômodo', ['Separar o que sai', 'Guardar o que fica', 'Limpar']]]],
  ['Mudar de casa', 'amber', [['Antes', ['Lista de lugares', 'Visitar 3', 'Contrato']], ['Mudança', ['Caixas por cômodo', 'Transporte', 'Trocar endereço']]]],
  ['Criar algo meu', 'violet', [['Ideia', ['Escrever em uma frase', 'Mostrar a alguém']], ['Primeira versão', ['Fazer o mínimo', 'Usar por uma semana']]]],
  ['Pôr documentos em dia', 'blueprint', [['Levantar', ['Listar o que venceu']], ['Resolver', ['Agendar', 'Ir com tudo separado']]]]
];
const DOCS = ['RG', 'CNH', 'Passaporte', 'Seguro', 'Contrato de aluguel'];
const PHRASES = ['Feito é melhor que perfeito.', 'Só o próximo passo.', 'Descansar também conta.', 'Um dia ruim não apaga os bons.'];

const meds = () => (state.healthGroups || []).flatMap((g) => g.items || []);
const pushAll = (list, items) => { list.push(...items); };
/** Apagar algo por uma resposta sempre pode ser desfeito. */
function keepUndo(key, message) {
  const before = structuredClone(state[key]);
  toastUndo(message, () => { state[key] = before; saveState(); rerender(); });
}
const lifeList = (key) => (Array.isArray(state.vida[key]) ? state.vida[key] : (state.vida[key] = []));

/**
 * Perguntas. `hide`: seção que "Não uso" esconde. `picks`: opções [id, rótulo, ícone]; `one` = só uma.
 * `start`: o que já vem marcado. `ready`: já está preenchido por outro caminho. `save(picks, set)` devolve texto = erro.
 */
const STEPS = [
  { id: 'nome', tone: 'emerald', ico: 'user', q: 'Como quer ser chamado?', ready: () => !!state.profile?.name, extra: () => text('fl-a', 'Seu nome ou apelido', 'maxlength="40" autocomplete="given-name"'),
    save: () => { if (!val('fl-a')) return 'Escreva um nome.'; state.profile = { ...state.profile, name: val('fl-a') }; return null; } },
  { id: 'habitos', tone: 'lime', ico: 'sparkles', hide: 'bemestar', q: 'Quais hábitos quer acompanhar?', hint: '3 ou 4 já bastam.',
    picks: () => { const cur = habitList(); return [...cur.map((h) => [h.id, h.label, h.ico]), ...HABIT_IDEAS.filter((h) => !cur.some((c) => c.id === h.id || same(c.label, h.label))).map((h) => [`+${h.label}`, h.label, h.ico])]; },
    start: () => habitList().map((h) => h.id),
    save: (p) => {
      if (!p.size) return 'Escolha pelo menos um, ou toque em Não uso.';
      const list = editableHabits();
      state.vida.habits = [...list.filter((h) => p.has(h.id)), ...HABIT_IDEAS.filter((h) => p.has(`+${h.label}`)).map((h) => ({ id: h.id || uid('hb'), label: h.label, ico: h.ico, days: [] }))];
      return null;
    } },
  { id: 'rotinas', tone: 'amber', ico: 'sun', q: 'Quer uma rotina pronta?', hint: 'Você muda os passos depois.', picks: () => ROUTINE_MODELS.filter((m) => !state.routines.some((r) => same(r.name, m.name))).map((m) => [m.name, `${m.name} · ${modelMinutes(m)} min`, m.ico]),
    save: (p) => { if (!p.size) return 'Escolha uma, ou toque em Pular.'; pushAll(state.routines, ROUTINE_MODELS.filter((m) => p.has(m.name)).map((m) => buildRoutine(m, uid))); return null; } },
  { id: 'remedios', tone: 'rose', ico: 'heart', q: 'Quais remédios ou vitaminas você toma?', hint: 'Desmarque os que não são seus.', none: 'Não tomo nada',
    picks: () => meds().map((m) => [m.id, `${m.name}${m.timeHint ? ` · ${m.timeHint}` : ''}`, 'heart']), start: () => meds().map((m) => m.id),
    extra: () => `<div class="fill-two">${text('fl-a', 'Outro (nome)', 'maxlength="60"')}<input class="input" type="time" id="fl-b" value="08:00" aria-label="Horário"></div>`,
    save: (p) => {
      if (p.size < meds().length) keepUndo('healthGroups', 'Remédios atualizados.');
      state.healthGroups.forEach((g) => { g.items = (g.items || []).filter((m) => p.has(m.id)); });
      state.healthGroups = state.healthGroups.filter((g) => g.items.length);
      if (val('fl-a')) {
        if (!state.healthGroups.length) state.healthGroups.push({ id: uid('hg'), name: 'Remédios', items: [] });
        state.healthGroups[0].items.push({ id: uid('m'), name: val('fl-a'), dose: '', timeHint: val('fl-b'), taken: false, takenAt: null });
      }
      return null;
    } },
  { id: 'treino', tone: 'rose', ico: 'dumbbell', q: 'Quantos treinos por semana?', hint: 'Escolha um plano pronto ou fique com o seu.', one: true,
    picks: () => [['', 'Manter o meu', 'check'], ...PLAN_TEMPLATES.map((t) => [t.id, `${t.name} · ${t.days.length}x`, 'dumbbell'])],
    save: (p) => { const id = [...p][0]; if (id === undefined) return 'Escolha uma opção.'; const undo = id && useWorkoutPlan(id); if (undo) toastUndo('Plano de treino trocado.', () => { undo(); saveState(); rerender(); }); return null; } },
  { id: 'dieta', tone: 'orange', ico: 'utensils', q: 'Preencher o cardápio da semana?', hint: 'Só os espaços vazios. Dá para trocar qualquer prato.', one: true,
    picks: () => AUTOFILL_STYLES.map((s) => [s.id || 'eq', s.label, 'utensils']),
    save: (p) => { const id = [...p][0]; if (!id) return 'Escolha um estilo.'; autofillWeek(id === 'eq' ? '' : id); return null; } },
  { id: 'dinheiro', tone: 'violet', ico: 'wallet', hide: 'dinheiro', q: 'Quanto pode gastar por mês?', hint: 'Contando as contas fixas. Um chute já serve.', one: true, ready: () => Number(state.vida.money?.budget) > 0,
    picks: () => [1000, 1500, 2000, 3000, 5000].map((v) => [String(v), `R$ ${v.toLocaleString('pt-BR')}`, 'wallet']), extra: () => text('fl-a', 'Outro valor', 'inputmode="decimal"'),
    save: (p) => {
      const v = parseMoney(val('fl-a')) || Number([...p][0]) || 0;
      if (!v) return 'Escolha ou escreva um valor.';
      state.vida.money = { entries: [], ...state.vida.money, budget: v };
      return null;
    } },
  { id: 'contas', tone: 'violet', ico: 'calendar', hide: 'dinheiro', none: 'Pular', q: 'Quais contas chegam todo mês?', hint: 'Marque e ponha o valor e o dia.',
    picks: () => [...(state.subs || []).map((s) => [s.id, s.name, 'check']), ...BILLS.filter(([n]) => !(state.subs || []).some((s) => same(s.name, n))).map(([n]) => [`+${n}`, n, 'plus'])],
    start: () => (state.subs || []).map((s) => s.id),
    extra: (p) => BILLS.map(([n, day], i) => (!p.has(`+${n}`) ? '' : `<div class="fill-bill"><span class="small">${n}</span>${text(`fl-v${i}`, 'R$', `inputmode="decimal" aria-label="Valor de ${n}"`)}<input class="input" type="number" min="1" max="31" id="fl-d${i}" value="${day}" aria-label="Dia de ${n}"></div>`)).join(''),
    save: (p) => {
      const added = BILLS.flatMap(([name, day, category], i) => (!p.has(`+${name}`) ? [] : [{ id: uid('sb'), name, price: parseMoney(val(`fl-v${i}`)), day: Math.min(31, Math.max(1, Number(val(`fl-d${i}`)) || day)), category, using: true, since: todayISO() }]));
      if (added.some((b) => !b.price)) return 'Falta o valor de uma conta.';
      if ((state.subs || []).some((s) => !p.has(s.id))) keepUndo('subs', 'Contas atualizadas.');
      state.subs = [...(state.subs || []).filter((s) => p.has(s.id)), ...added];
      return null;
    } },
  { id: 'casa', tone: 'violet', ico: 'home', hide: 'casa', q: 'Como quer cuidar da casa?', one: true, ready: () => modView('casa', { chores: [] }).chores.length > 0,
    picks: () => CHORE_MODELS.map((m, i) => [String(i), `${m.name} · ${m.items.length} tarefas`, 'home']),
    save: (p) => {
      const m = CHORE_MODELS[Number([...p][0])];
      if (!m) return 'Escolha uma opção.';
      const d = modData('casa', { chores: [] });
      pushAll(d.chores, modelChores(m, [...d.chores.map((c) => c.title), ...(state.radar || []).map((r) => r.name)], todayISO()).map((t) => ({ id: uid('ch'), ...t })));
      return null;
    } },
  { id: 'pet', tone: 'violet', ico: 'paw', hide: 'pet', q: 'Tem algum bichinho?', none: 'Não tenho', one: true, ready: () => modView('pet', { pets: [] }).pets.length > 0,
    picks: () => SPECIES.map((s) => [s, s, 'paw']), extra: () => text('fl-a', 'Nome dele', 'maxlength="40"'),
    save: (p) => {
      const species = [...p][0];
      if (!species || !val('fl-a')) return 'Escolha o animal e escreva o nome.';
      modData('pet', { pets: [] }).pets.push({ id: uid('pet'), name: val('fl-a'), species, birth: '', photo: '', health: [], weights: [], diary: [], log: {}, cares: CARE_MODELS[species].map(([name, times]) => ({ id: uid('pt'), name, times, days: [] })) });
      return null;
    } },
  { id: 'autocuidado', tone: 'rose', ico: 'sparkles', hide: 'autocuidado', q: 'Quer lembrar do cuidado com a pele?', ready: () => modView('autocuidado', { steps: [] }).steps.length > 0,
    picks: () => [['manha', `Manhã: ${TURN_MODELS.manha.join(', ').toLowerCase()}`, 'sun'], ['noite', `Noite: ${TURN_MODELS.noite.join(', ').toLowerCase()}`, 'moon']],
    save: (p) => { if (!p.size) return 'Escolha manhã, noite ou os dois.'; const d = modData('autocuidado', { steps: [] }); [...p].forEach((turn) => pushAll(d.steps, TURN_MODELS[turn].map((name) => ({ id: uid('ac'), turn, name, days: [] })))); return null; } },
  { id: 'pessoas', tone: 'pink', ico: 'users', hide: 'relacoes', q: 'De quem você não quer esquecer?', ready: () => (state.vida.people || []).length > 0,
    extra: () => text('fl-a', 'Nome', 'maxlength="60"') + when('fl-b', 'Aniversário (opcional)'), one: true, pickLabel: 'Lembrar de falar', picks: () => [['0', 'Não', 'x'], ['7', 'Toda semana', 'clock'], ['30', 'Todo mês', 'calendar']], start: () => ['0'],
    save: (p) => { if (!val('fl-a')) return 'Escreva o nome.'; lifeList('people').unshift({ id: uid('vg'), name: val('fl-a'), relation: '', birthday: val('fl-b'), everyDays: Number([...p][0]) || 0, notes: '', lastContact: '' }); return null; } },
  { id: 'metas', tone: 'sky', ico: 'target', hide: 'metas', q: 'O que quer conquistar?', ready: () => (state.vida.goals || []).some((g) => !g.done), picks: () => GOALS.map((g) => [g.title, g.title, 'target']), extra: () => text('fl-a', 'Ou escreva a sua', 'maxlength="80"'),
    save: (p) => {
      const made = GOALS.filter((g) => p.has(g.title));
      if (val('fl-a')) made.push({ title: val('fl-a'), area: 'Pessoal' });
      if (!made.length) return 'Escolha ou escreva uma meta.';
      lifeList('goals').unshift(...made.map((g) => ({ id: uid('vg'), done: false, title: g.title, area: g.area, deadline: '', target: g.target || 0, unit: g.unit || '', current: 0, step: g.step || 1, horizon: 'ano', photo: '', steps: (g.steps || []).map((t) => ({ id: uid('gs'), text: t, done: false })) })));
      return null;
    } },
  { id: 'estudos', tone: 'sky', ico: 'book', q: 'O que está estudando?', none: 'Não estou estudando', picks: () => COURSES.filter(([n]) => !(state.courses || []).some((c) => same(c.name, n))).map(([n]) => [n, n, 'book']), extra: () => text('fl-a', 'Outro curso', 'maxlength="80"'),
    save: (p) => {
      const made = COURSES.filter(([n]) => p.has(n));
      if (val('fl-a')) made.push([val('fl-a'), 'Curso', 'slate', ['Módulo 1']]);
      if (!made.length) return 'Escolha ou escreva um curso.';
      pushAll(state.courses, made.map(([name, category, coverBg, subjects]) => ({ id: uid('crs'), name, category, coverBg, coverStyle: 'folder', schedule: '', driveUrl: '', platformUrl: '', notes: '', subjects: subjects.map((s) => ({ id: uid('sub'), name: s, completedLessons: 0, totalLessons: 10, driveUrl: '', notes: '' })) })));
      return null;
    } },
  { id: 'projetos', tone: 'sky', ico: 'folder', q: 'Tem algum projeto parado?', picks: () => PROJECTS.filter(([n]) => !(state.projects || []).some((x) => same(x.name, n))).map(([n]) => [n, n, 'folder']), extra: () => text('fl-a', 'Ou escreva o seu', 'maxlength="80"'),
    save: (p) => {
      const made = PROJECTS.filter(([n]) => p.has(n));
      if (val('fl-a')) made.push([val('fl-a'), 'slate', [['Primeiros passos', ['Definir o próximo passo']]]]);
      if (!made.length) return 'Escolha ou escreva um projeto.';
      pushAll(state.projects, made.map(([name, coverBg, ms]) => ({
        id: uid('prj'), name, category: 'Pessoal', status: 'Ativo', deadline: '', goal: '', notes: '', driveUrl: '', coverBg, coverStyle: 'folder', coverImage: '', budget: [], showBudget: false, tracked: true,
        milestones: ms.map(([title, tasks]) => ({ id: uid('ms'), title, tasks: tasks.map((t) => ({ id: uid('pt'), text: t, done: false, priority: 'Média' })) }))
      })));
      return null;
    } },
  { id: 'trabalho', tone: 'sky', ico: 'briefcase', hide: 'carreira', q: 'O que precisa entregar no trabalho?', ready: () => modView('carreira', { tasks: [] }).tasks.some((t) => !t.done), extra: () => text('fl-a', 'Ex: relatório do mês', 'maxlength="120"') + when('fl-b', 'Prazo (opcional)'),
    save: () => { if (!val('fl-a')) return 'Escreva o que é.'; modData('carreira', { tasks: [] }).tasks.unshift({ id: uid('vg'), title: val('fl-a'), due: val('fl-b'), done: false, doneOn: '' }); return null; } },
  { id: 'biblioteca', tone: 'pink', ico: 'book', hide: 'biblioteca', q: 'O que está lendo ou assistindo?', one: true, picks: () => [['Livro', 'Livro', 'book'], ['Série', 'Série', 'layers'], ['Filme', 'Filme', 'play'], ['Anime', 'Anime', 'star'], ['Jogo', 'Jogo', 'target']], start: () => ['Livro'], extra: () => text('fl-a', 'Título', 'maxlength="160"'),
    save: (p) => {
      const type = [...p][0] || 'Livro';
      if (!val('fl-a')) return 'Escreva o título.';
      lifeList('mediaItems').unshift({ id: uid('vg'), title: val('fl-a'), type, unit: defaultUnit(type), total: 0, coverUrl: '', status: 'Consumindo', progress: 0, rating: 0, url: '', source: 'manual', notes: '' });
      return null;
    } },
  { id: 'viagens', tone: 'pink', ico: 'plane', hide: 'viagens', q: 'Para onde quer ir?', hint: 'Sem data vira sonho; com data, contagem regressiva.', ready: () => modView('viagens', { trips: [] }).trips.length > 0, extra: () => text('fl-a', 'Lugar', 'maxlength="80"') + when('fl-b', 'Ida (opcional)'),
    save: () => {
      if (!val('fl-a')) return 'Escreva o lugar.';
      modData('viagens', { trips: [] }).trips.unshift({ id: uid('vg'), title: val('fl-a'), place: val('fl-a'), start: val('fl-b'), end: val('fl-b'), notes: '', status: !val('fl-b') ? 'sonho' : val('fl-b') < todayISO() ? 'fui' : 'planejando' });
      return null;
    } },
  { id: 'documentos', tone: 'violet', ico: 'folder', hide: 'documentos', q: 'Qual documento vence?', hint: 'Avisamos antes. Não guarde números aqui.', one: true, ready: () => (state.vida.documents || []).length > 0, picks: () => DOCS.map((d) => [d, d, 'folder']), extra: () => when('fl-b', 'Vence em'),
    save: (p) => { const name = [...p][0]; if (!name || !val('fl-b')) return 'Escolha o documento e a data.'; lifeList('documents').unshift({ id: uid('vg'), name, type: name === 'Seguro' ? 'Seguro' : 'Documento', expires: val('fl-b'), place: '' }); return null; } },
  { id: 'frase', tone: 'pink', ico: 'star', hide: 'eu', q: 'Uma frase para os dias difíceis', one: true, picks: () => PHRASES.map((f) => [f, f, 'star']), extra: () => text('fl-a', 'Ou a sua', 'maxlength="140"'),
    save: (p) => {
      const content = val('fl-a') || [...p][0];
      if (!content) return 'Escolha ou escreva uma frase.';
      const cur = lifeList('selfKnowledge').find((b) => b.kind === 'mantra');
      if (cur) { const old = cur.content; cur.content = content; toastUndo('Frase trocada.', () => { cur.content = old; saveState(); rerender(); }); } else state.vida.selfKnowledge.unshift({ id: uid('vg'), kind: 'mantra', title: 'Minha frase', content, color: '#3ee8c0', tags: [] });
      return null;
    } }
];

/** Perguntas em aberto hoje: não respondidas, não adiadas e de seções visíveis. */
export function fillPending(today = todayISO()) {
  const v = fillView();
  return STEPS.filter((s) => !v.done.includes(s.id) && !(v.later[s.id] > today) && !(s.hide && (state.ui.hiddenMods || []).includes(s.hide)) && !(s.ready && s.ready()));
}
export function fillProgress() {
  const v = fillView();
  const done = STEPS.filter((s) => v.done.includes(s.id) || (s.hide && (state.ui.hiddenMods || []).includes(s.hide)) || (s.ready && s.ready())).length;
  return { done, total: STEPS.length };
}

/** Convite discreto no fim da tela inicial; some por uma semana no x e para sempre quando acaba. */
export function renderFillCard({ always = false } = {}) {
  const today = todayISO();
  const n = fillPending(today).length;
  if (!n || (!always && fillView().hideUntil > today)) return '';
  const { done, total } = fillProgress();
  return `
    <div class="fill-card" data-tone="violet">
      <button type="button" class="fill-card-main" data-action="fill-open">
        <span class="hub-tile-ico">${icon('sparkles', 16)}</span>
        <span class="flex-1" style="min-width:0"><strong class="small">Tempo livre? Preencher aos poucos</strong><span class="fill-bar"><i style="width:${Math.round((done / total) * 100)}%"></i></span></span>
        <span class="tiny mono muted">${done}/${total}</span>
      </button>
      ${always ? '' : `<button type="button" class="btn btn-icon" data-action="fill-hide" aria-label="Esconder por uma semana">${icon('x', 14)}</button>`}
    </div>`;
}

function openStart() {
  const list = fillPending();
  const opt = (n, label) => `<button type="button" class="btn fill-time" data-action="fill-start" data-n="${n}"><strong>${label}</strong><span class="tiny muted">${n} ${n === 1 ? 'pergunta' : 'perguntas'}</span></button>`;
  openModal('Preencher aos poucos', `
    <p class="small muted mb-2">Quanto tempo você tem?</p>
    <div class="fill-times mb-3">${opt(Math.min(3, list.length), '1 min')}${list.length > 3 ? opt(Math.min(8, list.length), '3 min') : ''}${list.length > 8 ? opt(list.length, 'Tudo') : ''}</div>
    <p class="small muted mb-2">Ou escolha o assunto</p>
    <div class="fill-topics">${list.map((s) => `<button type="button" class="fill-topic" data-tone="${s.tone}" data-action="fill-one" data-id="${s.id}"><span class="hub-tile-ico">${icon(s.ico, 15)}</span><span class="small">${s.q}</span></button>`).join('')}</div>`,
  '', { noAutoFocus: true });
}

function renderStep({ keep = false } = {}) {
  while (queue[at]?.hide && (state.ui.hiddenMods || []).includes(queue[at].hide)) at += 1; // escondida numa resposta anterior
  const s = queue[at];
  if (!s) return finish();
  const typed = keep ? Object.fromEntries([...document.querySelectorAll('.fill-step input')].map((i) => [i.id, i.value])) : {};
  if (!keep) answer = new Set(s.start ? s.start() : []);
  const picks = s.picks ? s.picks() : [];
  const extra = s.extra ? s.extra(answer) : '';
  const chips = picks.length ? `${s.pickLabel ? `<span class="label mb-0">${s.pickLabel}</span>` : ''}<div class="fill-chips">${picks.map(([id, label, ico]) => `<button type="button" class="fill-chip ${answer.has(id) ? 'on' : ''}" data-action="fill-pick" data-id="${esc(id)}" aria-pressed="${answer.has(id)}">${icon(answer.has(id) ? 'check' : ico, 15)}<span>${esc(label)}</span></button>`).join('')}</div>` : '';
  openModal(queue.length > 1 ? `${at + 1} de ${queue.length}` : 'Preencher', `
    <div class="fill-step" data-tone="${s.tone}" data-step="${s.id}">
      <span class="fill-bar is-top"><i style="width:${Math.round((at / queue.length) * 100)}%"></i></span>
      <div class="fill-head"><span class="hub-tile-ico">${icon(s.ico, 24)}</span><div><h3 class="fill-q">${s.q}</h3>${s.hint ? `<p class="tiny muted">${s.hint}</p>` : ''}</div></div>
      ${s.pickLabel ? extra + chips : chips + extra}
    </div>`, `
    <button type="button" class="btn btn-ghost" data-action="fill-later">Depois</button>
    <button type="button" class="btn btn-ghost" data-action="fill-none">${s.none || (s.hide ? 'Não uso' : 'Pular')}</button>
    <button type="button" class="btn btn-primary" data-action="fill-save">${at + 1 < queue.length ? 'Próxima' : 'Pronto'}</button>`, { noAutoFocus: true, preserveScroll: keep });
  Object.entries(typed).forEach(([id, v]) => { const el = byId(id); if (el) el.value = v; });
  return null;
}

let rerender = () => {};
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('.fill-step input')) document.querySelector('[data-action="fill-save"]')?.click();
  });
}
function finish() {
  closeModal();
  playSfx('complete');
  rerender();
  const { done, total } = fillProgress();
  toast(done < total ? `Guardado: ${done} de ${total}. O resto fica para quando quiser.` : 'Tudo preenchido!', 'emerald');
}
function next(mark) {
  const s = queue[at];
  const d = fillData();
  mark(d, s);
  at += 1;
  saveState();
  rerender();
  renderStep();
}
const begin = (list, render) => { queue = list; at = 0; rerender = render; renderStep(); };

export const FILL_ACTIONS = {
  'fill-open': () => { playSfx('panel_open'); openStart(); },
  'fill-start': (el, render) => begin(fillPending().slice(0, Number(el.dataset.n) || 3), render),
  'fill-one': (el, render) => { const s = STEPS.find((x) => x.id === el.dataset.id); if (s) begin([s], render); },
  'fill-hide': (_, render) => { fillData().hideUntil = addDays(todayISO(), 7); saveState(); render(); toast('Volta em uma semana. Também está na aba Vida.'); },
  'fill-pick': (el) => {
    const s = queue[at];
    const { id } = el.dataset;
    if (s.one) answer = new Set(answer.has(id) && !s.start ? [] : [id]);
    else if (answer.has(id)) answer.delete(id); else answer.add(id);
    haptic('light');
    playSfx(answer.has(id) ? 'check' : 'uncheck');
    renderStep({ keep: true });
  },
  'fill-later': () => next((d, s) => { d.later[s.id] = addDays(todayISO(), 3); }),
  'fill-none': () => next((d, s) => {
    d.done.push(s.id);
    if (s.id === 'remedios' && meds().length) { keepUndo('healthGroups', 'Remédios apagados.'); state.healthGroups = []; }
    if (s.hide && s.id !== 'contas' && !(state.ui.hiddenMods || []).includes(s.hide)) {
      state.ui.hiddenMods = [...(state.ui.hiddenMods || []), s.hide];
      // Um toque errado não pode sumir com uma seção.
      toastUndo('Seção escondida.', () => {
        const v = fillData();
        v.done = v.done.filter((id) => id !== s.id);
        state.ui.hiddenMods = (state.ui.hiddenMods || []).filter((id) => id !== s.hide);
        saveState();
        rerender();
      });
    }
  }),
  'fill-save': () => {
    const s = queue[at];
    const error = s.save(answer);
    if (error) return toast(error, 'amber');
    haptic('success');
    return next((d) => { if (!d.done.includes(s.id)) d.done.push(s.id); });
  }
};

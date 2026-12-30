/** Vida › Saúde. Contrato em docs/MODULOS.md. */
import { state, saveState } from '../../state.js';
import { compressImageFileToDataUrl, esc, fmtFullDateBR, fmtShortDate, plural, safeImageUrl, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { playSfx } from '../../services/sound.js';
import { addDays, countdownLabel, daysBetween } from '../../services/lifeModel.js';
import { waterProgress } from '../../services/dayPlan.js';
import { modData, modView } from '../../services/registry.js';
import { MEASURES, appointments, average, bmi, buildHealthAgenda, careInfo, cycleStats, dialNumber, lastDays, latest, linePoints, nextVaccines, series, sortMeasures, splitByDate } from '../../services/models/saude.js';
import { fillChips, moreAdd, renderSaudeSection, renderTrackerSection } from '../saude.js';
import { byId, field, input, num, openForm, select, val } from '../formKit.js';
import { caresOf, lateCares, renderVidaHeader } from '../vidaShell.js';

const DEFAULTS = { consults: [], exams: [], vaccines: [], cycles: [], cycleOn: false, emergency: {} };
const view = () => modView('saude', DEFAULTS);
const data = () => modData('saude', DEFAULTS);
const measures = () => state.diet.bioimpedance || []; // a mesma lista que a Dieta usa

const dec = (n) => String(n).replace('.', ',');
const withUnit = (n, unit) => `${dec(n)}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`;
const VISITS = ['Clínico geral', 'Dentista', 'Oftalmologista', 'Dermatologista', 'Psicólogo', 'Psiquiatra'];
const EXAMS = ['Exame de sangue', 'Exame de urina', 'Raio X', 'Ultrassom', 'Eletrocardiograma'];
const VACCINES = ['Gripe', 'Covid', 'Tétano', 'Hepatite B', 'Febre amarela'];
/** Nomes prontos em um toque; os que a pessoa já usou vêm antes. */
const nameChips = (used, names) => fillChips([...new Set([...used.map((x) => x.name), ...names])].slice(0, 8).map((n) => [n, { 'sd-name': n }]));
const area = (id, value = '', attrs = '') => `<textarea class="textarea" id="${id}" ${attrs}>${esc(value || '')}</textarea>`;
const date = (id, value) => input(id, value, 'type="date"');
const small = (action, label) => `<button type="button" class="btn btn-sm btn-ghost" data-action="${action}">+ ${label}</button>`;
const dots = (parts) => parts.filter(Boolean).join(' · ');

/* ==================== PEÇAS ==================== */
const block = (id, title, sum, body) => `
  <details class="vida-details sd-block" id="sd-${id}">
    <summary><span class="sd-block-title">${title}</span><span class="tiny muted trunc-1 sd-block-sum">${sum}</span></summary>
    <div class="col" style="gap:10px;padding-bottom:12px">${body}</div>
  </details>`;

const row = (action, id, title, meta, trail = '') => `
  <button type="button" class="diet-pick-row" data-action="${action}" data-id="${esc(id)}">
    <span class="flex-1" style="min-width:0">
      <span class="small bold sd-wrap">${esc(title)}</span>
      ${meta ? `<span class="tiny muted sd-wrap">${meta}</span>` : ''}
    </span>
    ${trail ? `<span class="tiny mono muted" style="flex-shrink:0">${trail}</span>` : ''}
  </button>`;

/** Lista com os primeiros à vista e o resto fechado. */
const listOf = (id, rows, max = 4) => (rows.length ? `
  <div class="list-stack">${rows.slice(0, max).join('')}</div>
  ${rows.length > max ? `<details class="vida-details" id="sd-more-${id}"><summary><span class="tiny muted">Mais ${rows.length - max}</span></summary><div class="list-stack">${rows.slice(max).join('')}</div></details>` : ''}` : '');

const when = (iso, today, time = '') => `${fmtShortDate(iso)}${time ? ` ${esc(time)}` : ''}<br>${countdownLabel(daysBetween(today, iso))}`;

/* ==================== ÁGUA E SONO ==================== */
function bars(days, key, unit, label) {
  if (!days.some((d) => d[key])) return '';
  const top = Math.max(...days.map((d) => d[key]), key === 'water' ? 3 : 8);
  const avg = average(days.map((d) => d[key]));
  const text = avg ? `média ${withUnit(avg, unit)}` : 'sem registro';
  return `
    <div>
      <div class="between"><span class="tiny muted">${label}, 14 dias</span><span class="tiny mono muted">${text}</span></div>
      <div class="sd-bars" role="img" aria-label="${label} nos últimos 14 dias: ${text}">
        ${days.map((d) => `<span title="${fmtShortDate(d.iso)}: ${d[key] ? withUnit(d[key], unit) : 'sem registro'}"><i class="${d[key] ? '' : 'off'}" style="height:${Math.round((d[key] / top) * 100)}%"></i></span>`).join('')}
      </div>
      <div class="between tiny mono dim" aria-hidden="true"><span>${fmtShortDate(days[0].iso)}</span><span>hoje</span></div>
    </div>`;
}

function renderWaterSleep(today) {
  const days = lastDays(state.tracker, today);
  const { sleep } = days.at(-1);
  const wp = waterProgress(state.tracker);
  const charts = bars(days, 'water', 'L', 'Água') + bars(days, 'sleep', 'h', 'Sono');
  const avg = [['water', 'L'], ['sleep', 'h de sono']].map(([key, unit]) => [average(days.map((d) => d[key])), unit]).filter(([n]) => n).map(([n, unit]) => `${dec(n)} ${unit}`);
  return `
    <section class="panel" id="sd-water">
      <div class="sec-title mb-3">Água e sono</div>
      <div class="col" style="gap:10px">
          <div class="between">
            <span class="small"><b class="mono">${esc(wp.label)}</b></span>
            <span class="row" style="gap:6px">
              <button type="button" class="btn sd-step" data-action="corpo-water-add" data-ml="-250" aria-label="Tirar 250 ml" ${wp.ml <= 0 ? 'disabled' : ''}>−</button>
              <button type="button" class="btn sd-step" data-action="corpo-water-add" data-ml="250" aria-label="Somar 250 ml de água">+250 ml</button>
              <button type="button" class="btn sd-step" data-action="corpo-water-add" data-ml="500" aria-label="Somar 500 ml de água">+500 ml</button>
            </span>
          </div>
          <div class="between">
            <span class="small">${sleep ? `<b class="mono">${dec(sleep)}</b> h de sono` : 'Sono de hoje'}</span>
            <button type="button" class="btn sd-step" data-action="sleep-log-open">${sleep ? 'Mudar' : 'Anotar'}</button>
          </div>
      </div>
      ${charts ? `
        <details class="vida-details mt-2" id="sd-14">
          <summary><span class="label mb-0">14 dias</span><span class="tiny muted trunc-1 sd-block-sum">${avg.length ? `média ${avg.join(' e ')}` : ''}</span></summary>
          <div class="col mt-2" style="gap:14px">${charts}</div>
        </details>` : ''}
    </section>`;
}

/* ==================== MEDIDAS ==================== */
function lineChart(points, m) {
  const box = { w: 320, h: 110, pad: 12 };
  const pts = linePoints(points, box);
  const vs = points.map((p) => p.v);
  return `
    <div class="card">
      <div class="between"><span class="tiny muted">${m.label}</span><span class="tiny mono muted">${dec(Math.min(...vs))} a ${withUnit(Math.max(...vs), m.unit)}</span></div>
      <svg class="sd-line" viewBox="0 0 ${box.w} ${box.h}" role="img" aria-label="${m.label}: de ${withUnit(vs[0], m.unit)} em ${fmtFullDateBR(points[0].iso)} para ${withUnit(vs.at(-1), m.unit)} em ${fmtFullDateBR(points.at(-1).iso)}">
        <polyline points="${pts.map((p) => `${p.x},${p.y}`).join(' ')}"/>
        ${pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4"><title>${fmtFullDateBR(p.iso)}: ${withUnit(p.v, m.unit)}</title></circle>`).join('')}
      </svg>
      <div class="between tiny mono dim"><span>${fmtFullDateBR(points[0].iso)}</span><span>${fmtFullDateBR(points.at(-1).iso)}</span></div>
    </div>`;
}

function renderMeasures() {
  const list = measures();
  if (!list.length) return '';
  const charted = MEASURES.filter((m) => series(list, m.key).length > 1 && m.key !== 'heightCm');
  const cur = charted.find((m) => m.key === state.ui.saudeMeasure) || charted[0];
  const imc = bmi(list);
  const last = [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const main = ['weightKg', 'waistCm'].map((key) => ({ m: MEASURES.find((x) => x.key === key), p: latest(list, key) })).find((x) => x.p);
  const sum = main ? `${withUnit(main.p.v, main.m.unit)} · ${fmtShortDate(main.p.iso)}` : fmtShortDate(last[0].date);
  return block('medidas', 'Medidas', sum, `
    ${charted.length > 1 ? `<div class="notes-tags-strip">${charted.map((m) => `<button type="button" class="notes-tag-pill ${m === cur ? 'active' : ''}" data-action="saude-measure-pick" data-key="${m.key}" aria-pressed="${m === cur}">${m.label}</button>`).join('')}</div>` : ''}
    ${cur ? lineChart(series(list, cur.key), cur) : ''}
    ${imc ? `<p class="tiny muted"><b class="mono">IMC ${dec(imc)}</b> · referência geral para adultos, não avalia a saúde sozinho.</p>` : ''}
    ${listOf('medidas', last.map((x) => row('saude-measure', x.id, fmtFullDateBR(x.date), dots([...MEASURES.filter((m) => Number(x[m.key]) > 0).map((m) => `${m.label} ${withUnit(x[m.key], m.unit)}`), esc(x.note || '')]))), 3)}
    <div class="row-wrap" style="gap:6px">${small('saude-measure', 'Medida')}<button type="button" class="btn btn-sm btn-ghost" data-action="diet-open-generator">Montar cardápio</button></div>`);
}

function openMeasureForm(item, render) {
  if (!Array.isArray(state.diet.bioimpedance)) state.diet.bioimpedance = [];
  const list = state.diet.bioimpedance;
  const height = item ? item.heightCm : latest(list, 'heightCm')?.v;
  const f = (key, text = '') => {
    const m = MEASURES.find((x) => x.key === key);
    return field(text || `${m.label}${m.unit ? ` (${m.unit})` : ''}`, input(`sd-${key}`, (key === 'heightCm' ? height : item?.[key]) || '', 'type="number" min="0" step="any" inputmode="decimal"'));
  };
  openForm({
    title: item ? 'Editar medida' : 'Nova medida',
    body: `
      <div class="din-2">${field('Data', date('sd-date', item?.date || todayISO()))}${f('weightKg')}</div>
      <div class="din-2">${f('waistCm')}${f('heightCm')}</div>
      <details class="vida-details" ${item && MEASURES.slice(3).some((m) => Number(item[m.key]) > 0) ? 'open' : ''}>
        <summary><span class="small">Mais medidas (opcional)</span></summary>
        <div class="din-2">${f('hipCm')}${f('armCm')}${f('thighCm')}${f('bodyFatPct', 'Gordura (%)')}${f('muscleKg')}${f('waterPct')}${f('visceralFat')}${f('bmr')}</div>
      </details>
      ${field('Observação (opcional)', input('sd-note', item?.note), true)}`,
    list, item: item && named(item, `Medida de ${fmtShortDate(item.date)}`), make: {},
    render: () => { sortMeasures(list); saveState(); render(); },
    read: () => {
      const values = Object.fromEntries(MEASURES.map((m) => [m.key, num(`sd-${m.key}`)]));
      if (!Object.values(values).some(Boolean)) return 'Preencha pelo menos uma medida.';
      return { ...values, date: val('sd-date') || todayISO(), note: val('sd-note') };
    }
  });
}

/** Nome para o aviso "apagado" em registros sem nome; não é gravado. */
const named = (item, label) => Object.defineProperty(item, 'label', { value: label, enumerable: false, configurable: true, writable: true });

/* ==================== CONSULTAS E EXAMES ==================== */
function renderConsults(d, today) {
  if (!d.consults.length) return '';
  const { next, past } = splitByDate(d.consults, today);
  const soon = appointments({ consults: d.consults }).filter((a) => !a.done && a.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const count = (c) => String(c.questions || '').split('\n').filter((x) => x.trim()).length;
  const item = (c) => row('saude-consult', c.id, c.name, dots([
    c.done ? '<span class="primary">Feita</span>' : '', esc(c.place || ''),
    !c.done && count(c) ? plural(count(c), 'pergunta', 'perguntas') : '',
    c.said ? 'com anotações' : '', c.back && c.back >= today && !c.backDone ? `retorno ${fmtShortDate(c.back)}` : ''
  ]), c.date ? when(c.date, today, c.time) : 'sem data');
  return block('consultas', 'Consultas', soon ? `${countdownLabel(daysBetween(today, soon.date))} · ${esc(soon.name)}` : plural(d.consults.length, 'registro', 'registros'), `
    ${listOf('consultas', [...next, ...past].map(item))}
    <div>${small('saude-consult', 'Consulta')}</div>`);
}

function openConsultForm(item, render) {
  openForm({
    title: item ? 'Editar consulta' : 'Nova consulta',
    body: `
      ${field('Com quem ou especialidade', input('sd-name', item?.name, 'placeholder="Ex: Dentista"'))}
      ${item ? '' : nameChips(data().consults, VISITS)}
      <div class="din-2">${field('Data (opcional)', date('sd-date', item?.date))}${field('Hora (opcional)', input('sd-time', item?.time, 'type="time"'))}</div>
      <details class="vida-details" ${item ? 'open' : ''}>
        <summary><span class="label mb-0">Detalhes</span><span class="tiny muted trunc-1">local, perguntas, retorno</span></summary>
        ${field('Local (opcional)', input('sd-place', item?.place))}
        ${field('Perguntas para levar (opcional)', area('sd-q', item?.questions, 'placeholder="Uma por linha"'))}
        ${field('O que foi dito (opcional)', area('sd-said', item?.said))}
        ${field('Retorno (opcional)', date('sd-back', item?.back), true)}
        <div class="mt-2">${fillChips([['15 dias', 15], ['1 mês', 30], ['3 meses', 90], ['6 meses', 180]].map(([label, n]) => [label, { 'sd-back': addDays(item?.date || todayISO(), n) }]))}</div>
      </details>`,
    list: data().consults, item, make: { done: false }, render,
    read: () => {
      if (!val('sd-name')) return 'Diga com quem é a consulta.';
      const out = { name: val('sd-name'), date: val('sd-date'), time: val('sd-time'), place: val('sd-place'), questions: val('sd-q'), said: val('sd-said'), back: val('sd-back') };
      // Remarcou: a marcação de feito era da data antiga.
      if (item && item.date !== out.date) out.done = false;
      // Anotar o que foi dito já diz que a consulta aconteceu.
      if (out.said && out.said !== (item?.said || '') && out.date && out.date <= todayISO()) out.done = true;
      if (item && item.back !== out.back) out.backDone = false;
      return out;
    }
  });
}

function renderExams(d, today) {
  if (!d.exams.length) return '';
  const { next, past, coming } = splitByDate(d.exams, today);
  const soon = coming.find((e) => !e.done && !e.result);
  const waiting = d.exams.filter((e) => !e.result && !e.photo && (e.done || (e.date && e.date < today))).length;
  const item = (e) => row('saude-exam', e.id, e.name, dots([
    e.result ? esc(e.result.length > 90 ? `${e.result.slice(0, 90)}…` : e.result) : e.photo ? 'resultado em foto' : e.done || (e.date && e.date < today) ? 'falta anotar o resultado' : esc(e.place || ''),
    e.result && e.photo ? 'com foto' : ''
  ]), e.date ? (e.date >= today ? when(e.date, today, e.time) : fmtShortDate(e.date)) : 'sem data');
  return block('exames', 'Exames', soon ? `${countdownLabel(daysBetween(today, soon.date))} · ${esc(soon.name)}` : waiting ? `${waiting} sem resultado` : plural(d.exams.length, 'registro', 'registros'), `
    ${listOf('exames', [...next, ...past].map(item))}
    <div>${small('saude-exam', 'Exame')}</div>`);
}

function openExamForm(item, render) {
  let photo; // só entra nos dados se a pessoa trocar ou tirar a foto
  const preview = (url) => (safeImageUrl(url) ? `<img src="${esc(url)}" alt="Foto do exame" class="sd-photo"><button type="button" class="btn btn-sm btn-ghost mt-2" id="sd-photo-x">Tirar foto do registro</button>` : '');
  openForm({
    title: item ? 'Editar exame' : 'Novo exame',
    body: `
      ${field('Exame', input('sd-name', item?.name, 'placeholder="Ex: Hemograma"'))}
      ${item ? '' : nameChips(data().exams, EXAMS)}
      <div class="din-2">${field('Data (opcional)', date('sd-date', item?.date))}${field('Hora (opcional)', input('sd-time', item?.time, 'type="time"'))}</div>
      <details class="vida-details" ${item ? 'open' : ''}>
        <summary><span class="label mb-0">Detalhes</span><span class="tiny muted trunc-1">local, resultado</span></summary>
        ${field('Local (opcional)', input('sd-place', item?.place))}
        ${field('Resultado (opcional)', area('sd-res', item?.result), true)}
      </details>
      <div class="field mb-0"><span class="label">Foto (opcional)</span>
        <div id="sd-photo-box">${preview(item?.photo)}</div>
        <label class="btn btn-sm btn-ghost mt-2 sd-file">${icon('camera', 14)} Escolher foto<input type="file" accept="image/*" id="sd-photo"></label>
      </div>`,
    list: data().exams, item, make: { done: false }, render,
    read: () => {
      if (!val('sd-name')) return 'Diga qual é o exame.';
      const out = { name: val('sd-name'), date: val('sd-date'), time: val('sd-time'), place: val('sd-place'), result: val('sd-res') };
      if (photo !== undefined) out.photo = photo;
      if (item && item.date !== out.date) out.done = false;
      return out;
    }
  });
  const show = (url) => {
    byId('sd-photo-box').innerHTML = preview(url);
    const x = byId('sd-photo-x');
    if (x) x.onclick = () => { photo = ''; show(''); };
  };
  show(item?.photo);
  byId('sd-photo').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const save = byId('vg-save');
    save.disabled = true;
    try {
      const url = await compressImageFileToDataUrl(file, 900, 0.82, { aspect: 'free', title: 'Ajustar foto' });
      if (!safeImageUrl(url)) throw new Error('formato');
      photo = url;
      if (byId('sd-photo-box')) show(url);
    } catch (err) {
      if (!err?.cancelled) toast('Não foi possível abrir essa foto.', 'amber');
    }
    save.disabled = false;
  };
}

/* ==================== VACINAS ==================== */
function renderVaccines(d, today) {
  if (!d.vaccines.length) return '';
  const next = nextVaccines(d.vaccines);
  const list = [...d.vaccines].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const label = (iso) => (iso < today ? `era ${fmtShortDate(iso)}` : fmtShortDate(iso));
  return block('vacinas', 'Vacinas', next[0] ? `${label(next[0].next)} · ${esc(next[0].name)}` : plural(list.length, 'registro', 'registros'), `
    ${listOf('vacinas', list.map((v) => row('saude-vaccine', v.id, v.name, dots([esc(v.dose || ''), v.date ? fmtFullDateBR(v.date) : '', next.includes(v) ? `próxima: ${label(v.next)}` : '']))))}
    <div>${small('saude-vaccine', 'Vacina')}</div>`);
}

function openVaccineForm(item, render) {
  openForm({
    title: item ? 'Editar vacina' : 'Nova vacina',
    body: `
      ${field('Vacina', input('sd-name', item?.name, 'placeholder="Ex: Gripe"'))}
      ${item ? '' : nameChips(data().vaccines, VACCINES)}
      <div class="din-2">${field('Dose (opcional)', input('sd-dose', item?.dose, 'placeholder="Ex: 2ª dose"'))}${field('Tomei em (opcional)', date('sd-date', item?.date))}</div>
      ${field('Próxima (opcional)', date('sd-next', item?.next), true)}`,
    list: data().vaccines, item, make: {}, render,
    read: () => (val('sd-name') ? { name: val('sd-name'), dose: val('sd-dose'), date: val('sd-date'), next: val('sd-next') } : 'Diga qual é a vacina.')
  });
}

/* ==================== CICLO ==================== */
function renderCycle(d, today) {
  if (!d.cycleOn) return '';
  const list = [...d.cycles].sort((a, b) => b.start.localeCompare(a.start));
  const s = cycleStats(list, today);
  const open = openPeriod(list, today);
  const range = s.from && s.to >= today ? `${fmtShortDate(s.from)} a ${fmtShortDate(s.to)}` : '';
  return block('ciclo', 'Ciclo menstrual', s.day ? `dia ${s.day}` : 'sem registro', `
    <div class="between" style="gap:8px">
      <span class="small">${range ? `Próxima: entre <b>${range.replace(' a ', '</b> e <b>')}</b>` : s.avg ? 'Sem estimativa agora' : 'Com dois inícios aparece uma estimativa'}</span>
      <button type="button" class="btn btn-sm" style="flex-shrink:0" data-action="saude-cycle-today">${open ? 'Terminou hoje' : 'Começou hoje'}</button>
    </div>
    ${range ? `<p class="tiny muted">Estimativa pela média de ${s.avg} dias. Não serve como método contraceptivo.</p>` : ''}
    ${listOf('ciclo', list.map((c) => row('saude-cycle', c.id, `${fmtShortDate(c.start)}${c.end ? ` a ${fmtShortDate(c.end)}` : ''}`, esc(c.symptoms || ''), c.end ? plural(daysBetween(c.start, c.end) + 1, 'dia', 'dias') : '')), 3)}
    <div class="row-wrap" style="gap:6px">${small('saude-cycle', 'Registro')}<button type="button" class="btn btn-sm btn-ghost" data-action="saude-cycle-switch">Desligar</button></div>`);
}

/** Menstruação começada há até 15 dias e ainda sem fim anotado. */
const openPeriod = (cycles, today) => cycles.find((c) => !c.end && c.start <= today && daysBetween(c.start, today) <= 15);

function openCycleForm(item, render) {
  openForm({
    title: item ? 'Editar registro' : 'Novo registro',
    body: `
      <div class="din-2">${field('Início', date('sd-start', item?.start || todayISO()))}${field('Fim (opcional)', date('sd-end', item?.end))}</div>
      ${field('Sintomas (opcional)', area('sd-sym', item?.symptoms), true)}`,
    list: data().cycles, item: item && named(item, `Registro de ${fmtShortDate(item.start)}`), make: {}, render,
    read: () => {
      const start = val('sd-start');
      const end = val('sd-end');
      if (!start) return 'Informe o início.';
      if (end && end < start) return 'O fim vem antes do início.';
      return { start, end, symptoms: val('sd-sym') };
    }
  });
}

/* ==================== EMERGÊNCIA ==================== */
const BLOOD = ['Não sei', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function renderEmergency(d) {
  const e = d.emergency || {};
  const tel = dialNumber(e.phone);
  const line = (label, text) => (text ? `<div><span class="label mb-0">${label}</span><span class="small sd-wrap">${esc(text)}</span></div>` : '');
  if (!(e.blood || e.allergies || e.info || e.contact || tel)) return '';
  return block('emergencia', 'Emergência', dots([esc(e.blood || ''), e.allergies ? 'alergias' : '', esc(e.contact || '')]) || 'preenchido', `
    <div class="card col" style="gap:8px">${line('Tipo sanguíneo', e.blood)}${line('Alergias', e.allergies)}${line('Outras informações', e.info)}${line('Contato', dots([e.contact, e.phone]))}</div>
    ${tel ? `<a class="btn btn-cyan" href="tel:${tel}">Ligar para ${esc(e.contact || e.phone)}</a>` : ''}
    <div><button type="button" class="btn btn-sm btn-ghost" data-action="saude-emergency">Editar</button></div>`);
}

function openEmergencyForm(render) {
  const e = data().emergency;
  const holder = [];
  openForm({
    title: 'Emergência',
    body: `
      ${field('Tipo sanguíneo', select('sd-blood', BLOOD, e.blood))}
      ${field('Alergias (opcional)', area('sd-all', e.allergies))}
      ${field('Outras informações (opcional)', area('sd-info', e.info))}
      <div class="din-2">${field('Contato (opcional)', input('sd-contact', e.contact, 'placeholder="Nome"'), true)}${field('Telefone', input('sd-phone', e.phone, 'type="tel" inputmode="tel" autocomplete="off"'), true)}</div>`,
    list: holder, render,
    read: () => {
      if (val('sd-phone') && !dialNumber(val('sd-phone'))) return 'Confira o telefone.';
      const out = { blood: val('sd-blood') === BLOOD[0] ? '' : val('sd-blood'), allergies: val('sd-all'), info: val('sd-info'), contact: val('sd-contact'), phone: val('sd-phone') };
      Object.assign(e, out);
      return out;
    }
  });
}

/* ==================== MÓDULO ==================== */
const opener = (key, form) => (el, render) => {
  const item = el.dataset.id ? data()[key].find((x) => x.id === el.dataset.id) : null;
  if (item || !el.dataset.id) form(item, render);
};

export const saudeModule = {
  id: 'saude',
  label: 'Saúde',
  ico: 'heart',

  render: () => {
    const today = todayISO();
    const d = view();
    const cares = renderTrackerSection();
    const blocks = [
      ['radar-add', 'Cuidado', cares], ['saude-measure', 'Medida', renderMeasures()], ['saude-consult', 'Consulta', renderConsults(d, today)],
      ['saude-exam', 'Exame', renderExams(d, today)], ['saude-vaccine', 'Vacina', renderVaccines(d, today)],
      ['saude-emergency', 'Dados de emergência', renderEmergency(d)], ['saude-cycle-switch', 'Ciclo menstrual', renderCycle(d, today)]
    ];
    return `
      ${renderSaudeSection(renderVidaHeader('saude', { pencil: false }))}
      ${renderWaterSleep(today)}
      ${cares}
      <section class="panel" id="sd-records">
        ${blocks.slice(1).map(([, , html]) => html).join('')}
        ${moreAdd('sd-mais', blocks.filter(([, , html]) => !html).map(([action, name]) => [action, name]))}
      </section>`;
  },

  status: () => {
    const today = todayISO();
    const meds = (state.healthGroups || []).flatMap((g) => g.items || []);
    const taken = meds.filter((i) => i.taken).length;
    const due = caresOf('saude').filter((r) => careInfo(r, today).due).length;
    return {
      text: taken < meds.length ? `${taken} de ${plural(meds.length, 'remédio', 'remédios')}` : due ? plural(due, 'cuidado hoje', 'cuidados hoje') : meds.length ? 'Remédios em dia' : 'Remédios, exames',
      badge: lateCares('saude')
    };
  },

  // Remédios, cuidados, água e sono já entram no dia por dayPlan.js.
  today: (iso) => {
    const list = appointments(view()).filter((a) => a.date === iso).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    if (list.length > 3) {
      const done = list.filter((a) => a.done).length;
      return [{ id: 'varios', title: 'Consultas e exames', sub: `${done}/${list.length}`, part: done / list.length, done: done === list.length, open: true }];
    }
    return list.map((a) => ({ id: a.id, title: `${a.kind}: ${a.name}`, sub: dots([a.time, a.place]), done: a.done }));
  },

  toggle: (id) => {
    const d = data();
    const consult = d.consults.find((c) => id === c.id || id === `${c.id}:r`);
    if (consult) {
      const key = id === consult.id ? 'done' : 'backDone';
      consult[key] = !consult[key];
      return;
    }
    const exam = d.exams.find((e) => e.id === id);
    if (exam) exam.done = !exam.done;
  },

  agenda: (iso, days) => buildHealthAgenda(view(), state.healthGroups, iso).filter((a) => a.date <= addDays(iso, days)),

  actions: {
    'saude-measure': (el, render) => {
      const item = el.dataset.id ? measures().find((x) => x.id === el.dataset.id) : null;
      if (item || !el.dataset.id) openMeasureForm(item, render);
    },
    'saude-measure-pick': (el, render) => { state.ui.saudeMeasure = el.dataset.key; render(); },
    'saude-consult': opener('consults', openConsultForm),
    'saude-exam': opener('exams', openExamForm),
    'saude-vaccine': opener('vaccines', openVaccineForm),
    'saude-cycle': opener('cycles', openCycleForm),
    'saude-emergency': (_, render) => openEmergencyForm(render),
    'saude-cycle-switch': (_, render) => {
      const d = data();
      d.cycleOn = !d.cycleOn;
      playSfx('click');
      saveState();
      render();
      if (!d.cycleOn) toastUndo('Ciclo desligado. Os registros continuam guardados.', () => { d.cycleOn = true; saveState(); render(); });
    },
    'saude-cycle-today': (_, render) => {
      const today = todayISO();
      const { cycles } = data();
      const cur = openPeriod(cycles, today);
      const added = cur ? null : { id: uid('cy'), start: today, end: '', symptoms: '' };
      if (cur) cur.end = today;
      else cycles.unshift(added);
      haptic('success');
      playSfx('check');
      saveState();
      render();
      toastUndo(cur ? 'Fim registrado hoje' : 'Início registrado hoje', () => {
        if (cur) cur.end = '';
        else cycles.splice(cycles.indexOf(added), 1);
        saveState();
        render();
      });
    }
  }
};

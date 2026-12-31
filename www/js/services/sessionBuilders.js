import { state } from '../state.js';
import { todayISO, todayDayPT, diffDaysFromToday } from '../utils.js';

/* ==================== MEDITAÇÕES GUIADAS NATIVAS (CLARAS E 100% OFFLINE) ==================== */
export const GUIDED_MEDITATIONS = [
  {
    id: 'mg_foco',
    name: 'Clareza & Foco',
    durationMin: 5,
    desc: 'Para começar o dia ou antes de estudar/trabalhar sem dispersar.',
    cues: [
      { title: 'Postura confortável', text: 'Apoie os pés no chão, alongue a coluna sem rigidez e solte os ombros e a mandíbula.', sec: 45 },
      { title: 'Âncora na respiração', text: 'Apenas sinta o ar entrando pelas narinas e saindo devagar. Não precisa forçar o ritmo.', sec: 75 },
      { title: 'Quando a mente divagar', text: 'Pensamentos vão aparecer — isso é normal. Perceba sem se cobrar e volte gentilmente à respiração.', sec: 90 },
      { title: 'Intenção única', text: 'Escolha apenas a próxima coisa importante que você vai fazer agora. Esqueça o resto por enquanto.', sec: 60 },
      { title: 'Retorno suave', text: 'Faça uma respiração profunda, mexa os dedos das mãos e abra os olhos no seu tempo.', sec: 30 }
    ]
  },
  {
    id: 'mg_calma',
    name: 'Desacelerar Mente TDAH',
    durationMin: 4,
    desc: 'Quando a cabeça está barulhenta, acelerada ou sobrecarregada.',
    cues: [
      { title: 'Solte o corpo primeiro', text: 'Afaste a língua do céu da boca, solte os ombros e deixe os braços pesados.', sec: 45 },
      { title: 'Expiração mais longa', text: 'Inspire pelo nariz contando até 4 e solte bem devagar pela boca contando até 6.', sec: 75 },
      { title: 'Ouça o ambiente', text: 'Repare em 3 sons ao seu redor sem julgar — apenas observe como ondas que vêm e vão.', sec: 75 },
      { title: 'Aterrissagem', text: 'Sinta o contato do seu corpo na cadeira ou no chão. Você está seguro(a) e no controle agora.', sec: 45 }
    ]
  },
  {
    id: 'mg_pre_treino',
    name: 'Presença Pré-Treino',
    durationMin: 3,
    desc: 'Troca o modo "tela/trabalho" para o modo corpo presente antes de treinar.',
    cues: [
      { title: 'Chegar no corpo', text: 'Feche os olhos por um instante e sinta o peso nos pés e a postura firme.', sec: 40 },
      { title: 'Respiração energizante', text: 'Inspire fundo enchendo o abdômen e expire firme. 6 respirações lentas e presentes.', sec: 60 },
      { title: 'Visualizar execução', text: 'Imagine o primeiro exercício de hoje sendo feito com calma, técnica limpa e foco total.', sec: 50 },
      { title: 'Pronto para começar', text: 'Respire fundo uma última vez, abra os olhos e vamos nessa.', sec: 30 }
    ]
  },
  {
    id: 'mg_noite',
    name: 'Desligar à Noite',
    durationMin: 5,
    desc: 'Para encerrar o dia, largar pendências e preparar o sono.',
    cues: [
      { title: 'Encerrar o dia', text: 'Tudo o que ficou pendente já está salvo no HollowOS. Sua mente pode descansar agora.', sec: 50 },
      { title: 'Escaneamento corporal', text: 'Relaxe a testa, os olhos, o pescoço, os ombros, o peito e o abdômen, um de cada vez.', sec: 90 },
      { title: 'Respiração pesada', text: 'A cada expiração, imagine o corpo ficando um pouco mais leve e afundando no apoio.', sec: 100 },
      { title: 'Silêncio gentil', text: 'Apenas permaneça em silêncio por alguns segundos antes de seguir para o descanso.', sec: 60 }
    ]
  }
];

export const LOC_META = {
  academia: { label: 'Academia', short: 'Academia', tag: 'ABC 3×1' },
  casa: { label: 'Sem Equipamento', short: 'Sem Equipamento', tag: 'Peso Corporal' },
  praca: { label: 'Calistênicos', short: 'Calistênicos', tag: 'Barras & Paralelas' },
  alongamento: { label: 'Alongamento', short: 'Alongamento', tag: 'Mobilidade' },
  off: { label: 'Descanso (Off)', short: 'Descanso', tag: 'Recuperação' }
};

export function getWorkoutModalityLabel(loc) {
  if (!loc || loc === 'off') return 'Descanso';
  const mod = (state.workout?.modalities || []).find(m => m.id === loc);
  if (mod?.name) return mod.name;
  return LOC_META[loc]?.short || state.workout?.locations?.[loc]?.label || loc;
}

export const STUDY_MODES = {
  sprint: { label: 'Curto (15 + 3 min)', focusMin: 15, breakMin: 3, cycles: 2 },
  pomodoro: { label: 'Pomodoro (25m + 5m)', focusMin: 25, breakMin: 5, cycles: 2 },
  deep: { label: 'Longo (50 + 10 min)', focusMin: 50, breakMin: 10, cycles: 1 },
  free: { label: 'Sem relógio', focusMin: 0, breakMin: 0, cycles: 1 }
};

/* ==================== RESOLUÇÃO AUTOMÁTICA DA AGENDA DO DIA ==================== */
export function getTodayScheduledWorkout(dayKey = todayDayPT()) {
  const entry = state.workout?.weekSchedule?.[dayKey] || { loc: 'off', splitId: '' };
  if (!entry.loc || entry.loc === 'off') {
    return { day: dayKey, isOff: true, loc: 'off', split: null };
  }
  const splits = state.workout?.locations?.[entry.loc]?.splits || [];
  const split = splits.find(s => s.id === entry.splitId) || splits[0] || null;
  return { day: dayKey, isOff: !split, loc: entry.loc, split };
}

export function getTodayScheduledStudy(dayKey = todayDayPT()) {
  const entry = state.studyWeekSchedule?.[dayKey] || { courseId: '', subjectId: '', minutes: 25, mode: 'pomodoro' };
  if (entry.courseId === 'off' || entry.mode === 'off') {
    return { day: dayKey, isOff: true, course: null, subject: null, minutes: 0, mode: 'off' };
  }
  const courses = state.courses || [];
  const course = courses.find(c => c.id === entry.courseId) || courses[0] || null;
  let subject = null;
  if (course) {
    subject =
      (course.subjects || []).find(s => s.id === entry.subjectId) ||
      (course.subjects || []).find(s => (Number(s.completedLessons) || 0) < (Number(s.totalLessons) || 1)) ||
      (course.subjects || [])[0] ||
      null;
  }
  return {
    day: dayKey,
    isOff: false,
    course,
    subject,
    minutes: Number(entry.minutes) || 25,
    mode: STUDY_MODES[entry.mode] ? entry.mode : 'pomodoro'
  };
}

/* ==================== COMPILADOR: SESSÃO CORPO & MENTE (ORDEM DO USUÁRIO) ==================== */
export function buildBodyMindSteps(template = null, dayKey = todayDayPT()) {
  const blocks = Array.isArray(template) && template.length
    ? template
    : (state.workout?.sessionTemplate || []);

  const mind = state.workout?.mind || {};
  const stretch = state.workout?.stretching || {};
  const steps = [];

  for (const blk of blocks) {
    if (!blk || blk.enabled === false) continue;

    if (blk.type === 'breathing') {
      const list = mind.breathingPatterns || [];
      const pat = list.find(p => p.id === blk.refId) || list[0];
      if (pat) {
        steps.push({
          id: pat.id,
          kind: 'breathing',
          badge: 'Respiração Guiada',
          title: pat.name,
          note: pat.desc,
          pattern: pat
        });
      }
    } else if (blk.type === 'meditation_guided') {
      const med = GUIDED_MEDITATIONS.find(m => m.id === blk.refId) || GUIDED_MEDITATIONS[0];
      if (med) {
        med.cues.forEach((cue, i) => {
          steps.push({
            id: `${med.id}_${i}`,
            kind: 'guided-cue',
            badge: `Meditação · ${med.name}`,
            title: cue.title,
            cueText: cue.text,
            durationSec: cue.sec
          });
        });
      }
    } else if (blk.type === 'meditation_video') {
      const list = mind.meditationLinks || [];
      const vid = list.find(v => v.id === blk.refId) || list[0];
      if (vid) {
        steps.push({
          id: vid.id,
          kind: 'video',
          badge: 'Meditação (Vídeo)',
          title: vid.title,
          url: vid.url,
          durationSec: (Number(vid.durationMin) || 10) * 60
        });
      }
    } else if (blk.type === 'mind_free') {
      steps.push({
        id: blk.id || 'mind_free',
        kind: 'mind-free',
        badge: 'Pausa Consciente',
        title: 'Silêncio / Respiração Livre',
        stopwatch: true
      });
    } else if (blk.type === 'stretch_routine') {
      const list = stretch.routines || [];
      const rt = list.find(r => r.id === blk.refId) || list[0];
      if (rt) {
        (rt.items || []).forEach(item => {
          steps.push({
            id: item.id,
            kind: 'stretch-item',
            badge: `Alongamento · ${rt.name}`,
            title: item.name,
            rawName: item.name,
            note: item.note,
            demoKey: item.demoKey || 'stretch',
            mediaUrl: item.mediaUrl || '',
            demoItem: item,
            durationSec: Number(item.durationSec) || 45
          });
        });
      }
    } else if (blk.type === 'stretch_video') {
      const list = stretch.playlists || [];
      const pl = list.find(p => p.id === blk.refId) || list[0];
      if (pl) {
        steps.push({
          id: pl.id,
          kind: 'video',
          badge: 'Alongamento (Playlist)',
          title: pl.title,
          url: pl.url,
          durationSec: (Number(pl.durationMin) || 10) * 60
        });
      }
    } else if (blk.type === 'workout_auto') {
      let loc = blk.loc || 'auto';
      let split = null;

      if (loc === 'auto') {
        const sched = getTodayScheduledWorkout(dayKey);
        if (sched.isOff) continue;
        loc = sched.loc;
        split = sched.split;
      } else {
        const splits = state.workout?.locations?.[loc]?.splits || [];
        split = splits.find(s => s.id === blk.splitId) || splits[0] || null;
      }

      if (split) {
        const locLabel = getWorkoutModalityLabel(loc);
        (split.exercises || []).forEach(ex => {
          steps.push({
            id: ex.id,
            kind: 'exercise',
            badge: `${locLabel} · ${split.name}`,
            title: ex.name,
            rawName: ex.name,
            subtitle: `${ex.sets} × ${ex.reps}${ex.restSec ? ` · descanso ${ex.restSec}s` : ' · descanso por percepção'}`,
            load: ex.load || '',
            note: ex.note || '',
            demoKey: ex.demoKey || '',
            mediaUrl: ex.mediaUrl || '',
            demoItem: ex,
            durationSec: 0
          });
        });
      }
    }
  }

  return steps;
}

/* ==================== COMPILADOR: SESSÃO DE FOCO & ESTUDOS ==================== */
export function buildStudySteps({ courseId = '', subjectId = '', mode = 'pomodoro', customTitle = '', customMinutes = 0 } = {}) {
  const courses = state.courses || [];
  const course = courseId ? courses.find(c => c.id === courseId) : null;
  const subject = course && subjectId ? (course.subjects || []).find(s => s.id === subjectId) : null;
  const cfg = STUDY_MODES[mode] || STUDY_MODES.pomodoro;
  const titleBase = customTitle || (subject ? `${course.name}: ${subject.name}` : (course ? course.name : 'Foco'));
  const driveUrl = subject?.driveUrl || course?.driveUrl || '';
  const platformUrl = course?.platformUrl || '';

  const steps = [];
  if (mode === 'free') {
    steps.push({
      id: 'st_free',
      kind: 'study-focus',
      badge: 'Estudo & Foco Livre',
      title: titleBase,
      subtitle: 'Sem pressão de relógio — apenas comece.',
      stopwatch: true,
      courseId: course?.id || '',
      subjectId: subject?.id || '',
      driveUrl,
      platformUrl
    });
    return steps;
  }

  const focusMin = customMinutes > 0 ? customMinutes : cfg.focusMin;
  const cycles = cfg.cycles || 1;
  for (let i = 1; i <= cycles; i++) {
    steps.push({
      id: `st_f_${i}`,
      kind: 'study-focus',
      badge: cycles > 1 ? `Bloco de Foco ${i}/${cycles}` : 'Bloco de Foco',
      title: titleBase,
      subtitle: subject
        ? `Progresso atual: ${subject.completedLessons || 0}/${subject.totalLessons || 0} aulas`
        : 'Celular longe, uma única aba aberta.',
      durationSec: focusMin * 60,
      courseId: course?.id || '',
      subjectId: subject?.id || '',
      driveUrl,
      platformUrl
    });
    if (cfg.breakMin > 0 && i < cycles) {
      steps.push({
        id: `st_b_${i}`,
        kind: 'guided-cue',
        badge: 'Pausa Curta',
        title: `Descanso (${cfg.breakMin} min)`,
        cueText: 'Levante, beba um gole de água e olhe para longe da tela. Evite redes sociais na pausa para não perder o embalo.',
        durationSec: cfg.breakMin * 60
      });
    }
  }
  return steps;
}

/* ==================== ROTEAMENTO DINÂMICO DE ITENS EM ROTINAS (FIXO / POR DIA / SÓ HOJE) ==================== */
export function isTaskActiveToday(task, dayKey = todayDayPT(), isoDate = todayISO()) {
  if (!task) return false;
  if (task.onlyDate) return task.onlyDate === isoDate;
  if (Array.isArray(task.days) && task.days.length > 0) {
    return task.days.includes(dayKey);
  }
  return true;
}

/** Passos da rotina que valem hoje. No Lite ficam os essenciais; sem nenhum marcado, só o primeiro. */
export function routineSteps(routine, { dayKey = todayDayPT(), today = todayISO(), lite = !!state.ui.lowBattery } = {}) {
  const all = (routine?.tasks || []).filter((t) => isTaskActiveToday(t, dayKey, today));
  if (!lite) return all;
  const essential = all.filter((t) => t.essential);
  return essential.length ? essential : all.slice(0, 1);
}

/** Feita = todos os passos que valem agora estão marcados (o que se vê na lista é o que conta). */
export function routineDone(routine, opts) {
  const steps = routineSteps(routine, opts);
  return steps.length > 0 && steps.every((t) => t.done);
}

/** Acerta a data de conclusão pelos passos e mantém `completedDates` (últimos 60 dias); devolve true se a rotina fechou agora. */
export function settleRoutine(routine, today = todayISO()) {
  const was = routine.completedDate === today;
  const now = routineDone(routine);
  routine.completedDate = now ? today : null;
  const cutoff = (() => {
    const [y, m, d] = String(today || '').split('-').map(Number);
    if (!y || !m || !d) return '';
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - 60);
    return dt.toISOString().slice(0, 10);
  })();
  const set = new Set(Array.isArray(routine.completedDates) ? routine.completedDates : []);
  if (now) set.add(today);
  else set.delete(today);
  routine.completedDates = [...set]
    .filter((d) => typeof d === 'string' && (!cutoff || d >= cutoff))
    .sort();
  return now && !was;
}

/** Verifica se algum item (workout, study, hobby:id, med:id, meal:id, maint:id) está atribuído a uma rotina hoje. */
export function resolveItemRoutineAssignment(itemKey, dayKey = todayDayPT(), isoDate = todayISO()) {
  const routing = state.routineRouting || { rules: [], todayOverrides: { date: '', map: {} } };
  const validIds = new Set((state.routines || []).map(r => r.id));

  // 1. Prioridade máxima: override "Somente hoje"
  if (routing.todayOverrides?.date === isoDate && Object.prototype.hasOwnProperty.call(routing.todayOverrides.map || {}, itemKey)) {
    const ov = routing.todayOverrides.map[itemKey];
    if (ov === 'none') return { routineId: '', scopeLabel: '', source: 'override-none' };
    if (validIds.has(ov)) return { routineId: ov, scopeLabel: 'Só hoje', source: 'override' };
  }

  // 2. Prioridade 2: regra específica para o dia da semana atual
  const rules = Array.isArray(routing.rules) ? routing.rules : [];
  const dayRule = rules.find(r =>
    r.itemKey === itemKey &&
    r.mode === 'weekday' &&
    Array.isArray(r.days) &&
    r.days.includes(dayKey) &&
    validIds.has(r.routineId)
  );
  if (dayRule) {
    return { routineId: dayRule.routineId, scopeLabel: dayRule.days.join('/'), source: 'weekday' };
  }

  // 3. Prioridade 3: regra fixa ("Sempre")
  const alwaysRule = rules.find(r => r.itemKey === itemKey && r.mode === 'always' && validIds.has(r.routineId));
  if (alwaysRule) {
    return { routineId: alwaysRule.routineId, scopeLabel: 'Sempre', source: 'always' };
  }

  // 4. Fallback: já existe uma tarefa manual vinculada dentro de alguma rotina ativa hoje?
  for (const rt of (state.routines || [])) {
    for (const t of (rt.tasks || [])) {
      if (!isTaskActiveToday(t, dayKey, isoDate)) continue;
      if (itemKey === 'workout' && t.syncType === 'session_body_mind') return { routineId: rt.id, scopeLabel: 'Na rotina', source: 'task' };
      if (itemKey === 'study' && t.syncType === 'session_study') return { routineId: rt.id, scopeLabel: 'Na rotina', source: 'task' };
      if (itemKey === 'news' && t.syncType === 'session_news') return { routineId: rt.id, scopeLabel: 'Na rotina', source: 'task' };
      if (itemKey.startsWith('med:') && t.syncType === 'health' && t.syncTargetId === itemKey.slice(4)) return { routineId: rt.id, scopeLabel: 'Na rotina', source: 'task' };
      if (itemKey.startsWith('meal:') && t.syncType === 'meal' && t.syncTargetId === itemKey.slice(5)) return { routineId: rt.id, scopeLabel: 'Na rotina', source: 'task' };
      if (itemKey.startsWith('maint:') && t.syncType === 'radar' && t.syncTargetId === itemKey.slice(6)) return { routineId: rt.id, scopeLabel: 'Na rotina', source: 'task' };
    }
  }

  return { routineId: '', scopeLabel: '', source: 'none' };
}

/** Lista todos os itens agendados de hoje (Treino, Estudos, Hobbies do dia, Saúde, Manutenção, Próxima Refeição). */
export function getTodayDynamicItems(dayKey = todayDayPT(), isoDate = todayISO()) {
  const items = [];

  const todayWorkout = getTodayScheduledWorkout(dayKey);
  if (!todayWorkout.isOff) {
    items.push({
      itemKey: 'workout',
      kind: 'workout',
      tag: 'Treino',
      title: `${getWorkoutModalityLabel(todayWorkout.loc)} · ${todayWorkout.split.name.split('—')[0].trim()}`,
      done: state.tracker.workoutDoneDate === isoDate,
      action: 'workout-run-flow',
      actionLabel: 'Iniciar',
      meta: ''
    });
  }

  const todayStudy = getTodayScheduledStudy(dayKey);
  if (!todayStudy.isOff) {
    items.push({
      itemKey: 'study',
      kind: 'study',
      tag: 'Estudo',
      title: todayStudy.course
        ? `${todayStudy.course.name}${todayStudy.subject ? ` · ${todayStudy.subject.name}` : ''}`
        : 'Estudos de hoje',
      done: !!state.tracker.history?.[isoDate]?.study,
      action: 'switch-tab',
      actionLabel: 'Abrir →',
      meta: ''
    });
  }

  (state.hobbies || []).forEach(hb => {
    const isFixedToday = hb.scheduleMode === 'fixed' && Array.isArray(hb.scheduleDays) && hb.scheduleDays.includes(dayKey);
    const hasRule = resolveItemRoutineAssignment(`hobby:${hb.id}`, dayKey, isoDate).routineId;
    if (isFixedToday || hasRule) {
      items.push({
        itemKey: `hobby:${hb.id}`,
        kind: 'hobby',
        tag: 'Hobby',
        title: hb.name,
        refId: hb.id,
        done: (hb.practiceDates || []).includes(isoDate),
        action: 'hobby-log-min',
        actionLabel: '+15m',
        meta: hb.currentFocus || ''
      });
    }
  });

  (state.healthGroups || []).forEach(g => {
    (g.items || []).forEach(it => {
      items.push({
        itemKey: `med:${it.id}`,
        kind: 'med',
        tag: 'Saúde',
        title: it.name,
        gid: g.id,
        refId: it.id,
        done: !!it.taken,
        action: 'med-toggle',
        meta: it.timeHint || ''
      });
    });
  });

  (state.radar || []).forEach(entry => {
    const last = entry.history?.length ? entry.history[entry.history.length - 1] : null;
    const isDue = last === isoDate || diffDaysFromToday(last) >= entry.intervalDays;
    if (isDue) {
      items.push({
        itemKey: `maint:${entry.id}`,
        kind: 'maint',
        tag: 'Cuidados',
        title: entry.name,
        refId: entry.id,
        done: last === isoDate,
        action: 'radar-toggle',
        warn: last !== isoDate,
        meta: entry.category || ''
      });
    }
  });

  (state.diet?.meals || []).forEach(meal => {
    items.push({
      itemKey: `meal:${meal.id}`,
      kind: 'meal',
      tag: 'Dieta',
      title: meal.name,
      refId: meal.id,
      done: !!meal.done,
      action: 'meal-toggle',
      meta: meal.time || ''
    });
  });

  items.push({
    itemKey: 'news',
    kind: 'news',
    tag: 'Notícias',
    title: 'Notícias do dia',
    done: state.news?.lastReadDate === isoDate,
    action: 'routine-sub',
    actionLabel: 'Abrir →',
    meta: ''
  });

  return items.map(it => ({
    ...it,
    assignment: resolveItemRoutineAssignment(it.itemKey, dayKey, isoDate)
  }));
}

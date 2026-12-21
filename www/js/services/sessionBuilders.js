import { state } from '../state.js';
import { todayDayPT } from '../utils.js';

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
  academia: { label: 'Academia', short: 'Academia', tag: 'ABC 3×1 · Laércio' },
  casa: { label: 'Casa', short: 'Casa', tag: 'Sem Equipamentos' },
  praca: { label: 'Praça', short: 'Praça', tag: 'Calistenia' },
  off: { label: 'Descanso (Off)', short: 'Descanso', tag: 'Recuperação' }
};

export const BLOCK_TYPE_LABELS = {
  breathing: 'Respiração Guiada',
  meditation_guided: 'Meditação Guiada (no App)',
  meditation_video: 'Meditação (Vídeo YouTube)',
  stretch_routine: 'Alongamento (Rotina)',
  stretch_video: 'Alongamento (Playlist)',
  workout_auto: 'Treino Físico',
  mind_free: 'Silêncio / Timer Livre'
};

export const STUDY_MODES = {
  sprint: { label: 'Sprint TDAH (15m + 3m)', focusMin: 15, breakMin: 3, cycles: 2 },
  pomodoro: { label: 'Pomodoro (25m + 5m)', focusMin: 25, breakMin: 5, cycles: 2 },
  deep: { label: 'Deep Work (50m + 10m)', focusMin: 50, breakMin: 10, cycles: 1 },
  free: { label: 'Cronômetro Livre', focusMin: 0, breakMin: 0, cycles: 1 }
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
        const locLabel = LOC_META[loc]?.short || loc;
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
  const titleBase = customTitle || (subject ? `${course.name} — ${subject.name}` : (course ? course.name : 'Foco Profundo'));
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

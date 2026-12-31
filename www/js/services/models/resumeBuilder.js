/**
 * Gerador puro de Currículo (CV) a partir dos dados vivos do HollowOS:
 * Carreira + Projetos + Cursos + Conquistas + Badges opcionais (ex.: PCD).
 */
import { normalizeCareerProfile } from './linkedinImport.js';
import { normalizeProfile } from './profileKit.js';

const escHtml = (str) => String(str == null ? '' : str)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Monta a estrutura consolidada do currículo conforme opções selecionadas. */
export function buildResumeData(state, options = {}) {
  const opts = {
    includeProjects: true,
    includeCourses: true,
    includeWins: true,
    includeAccessibility: false,
    ...options
  };
  const car = state?.mods?.carreira || {};
  const cp = normalizeCareerProfile(car.profile);
  const eu = normalizeProfile(state?.mods?.eu?.profile);

  const name = cp.name || String(state?.profile?.name || '').trim() || 'Seu Nome';
  const location = cp.location || String(state?.userCity || '').trim();
  const projects = opts.includeProjects
    ? (state?.projects || []).filter((p) => p.status === 'Ativo' || p.status === 'Concluído').slice(0, 6).map((p) => ({
      name: p.name,
      goal: p.goal || p.notes || '',
      status: p.status
    }))
    : [];
  const courses = opts.includeCourses
    ? (state?.courses || []).slice(0, 8).map((c) => {
      const subs = c.subjects || [];
      const total = subs.reduce((n, s) => n + (Number(s.totalLessons) || 0), 0);
      const done = subs.reduce((n, s) => n + (Number(s.completedLessons) || 0), 0);
      return { name: c.name, pct: total ? Math.round((done / total) * 100) : 0 };
    })
    : [];
  const wins = opts.includeWins
    ? [...(car.wins || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 8)
    : [];
  const accessibilityBadges = opts.includeAccessibility
    ? eu.badges.filter((b) => b.category === 'neuro' || /pcd|autism|tea|tdah|libras/i.test(b.label)).map((b) => b.label)
    : [];

  return {
    name,
    headline: cp.headline,
    location,
    email: cp.email,
    phone: cp.phone,
    linkedinUrl: cp.linkedinUrl,
    portfolioUrl: cp.portfolioUrl,
    about: cp.about,
    experiences: cp.experiences,
    education: cp.education,
    skills: cp.skills,
    certifications: cp.certifications,
    languages: cp.languages,
    projects,
    courses,
    wins,
    accessibilityBadges
  };
}

/** Versão em texto limpo (amigável a sistemas ATS e fácil de copiar/colar). */
export function renderResumeText(cv) {
  const lines = [cv.name.toUpperCase()];
  if (cv.headline) lines.push(cv.headline);
  const contact = [cv.location, cv.email, cv.phone, cv.linkedinUrl, cv.portfolioUrl].filter(Boolean).join(' | ');
  if (contact) lines.push(contact);
  if (cv.accessibilityBadges?.length) lines.push(`Inclusão / Acessibilidade: ${cv.accessibilityBadges.join(', ')}`);

  if (cv.about) lines.push('', 'RESUMO', cv.about);
  if (cv.experiences?.length) {
    lines.push('', 'EXPERIÊNCIA');
    cv.experiences.forEach((e) => {
      lines.push(`- ${e.role}${e.company ? ` — ${e.company}` : ''}${e.period ? ` (${e.period})` : ''}`);
      if (e.summary) lines.push(`  ${e.summary}`);
    });
  }
  if (cv.education?.length) {
    lines.push('', 'FORMAÇÃO');
    cv.education.forEach((e) => lines.push(`- ${[e.degree, e.school, e.period].filter(Boolean).join(' — ')}`));
  }
  if (cv.skills?.length) lines.push('', 'COMPETÊNCIAS', cv.skills.join(' · '));
  if (cv.projects?.length) {
    lines.push('', 'PROJETOS');
    cv.projects.forEach((p) => lines.push(`- ${p.name}${p.goal ? `: ${p.goal}` : ''}`));
  }
  if (cv.wins?.length) {
    lines.push('', 'CONQUISTAS E RESULTADOS');
    cv.wins.forEach((w) => lines.push(`- ${w.title}${w.detail ? ` (${w.detail})` : ''}`));
  }
  if (cv.courses?.length) {
    lines.push('', 'CURSOS');
    cv.courses.forEach((c) => lines.push(`- ${c.name}${c.pct ? ` (${c.pct}%)` : ''}`));
  }
  if (cv.certifications?.length) {
    lines.push('', 'CERTIFICAÇÕES');
    cv.certifications.forEach((c) => lines.push(`- ${[c.name, c.issuer, c.date].filter(Boolean).join(' · ')}`));
  }
  if (cv.languages?.length) {
    lines.push('', 'IDIOMAS', cv.languages.map((l) => `${l.name}${l.level ? ` (${l.level})` : ''}`).join(' · '));
  }
  return lines.join('\n').trim();
}

/** Documento HTML autônomo pronto para salvar em PDF (Ctrl+P / Print) ou baixar. */
export function renderResumeHtml(cv, template = 'modern') {
  const isModern = template === 'modern';
  const contact = [cv.location, cv.email, cv.phone, cv.linkedinUrl, cv.portfolioUrl].filter(Boolean);
  const sec = (title, body) => (body ? `<section><h2>${escHtml(title)}</h2>${body}</section>` : '');

  const expHtml = cv.experiences?.length
    ? cv.experiences.map((e) => `<div class="item"><div class="row"><strong>${escHtml(e.role)}</strong><span>${escHtml(e.period || '')}</span></div>${e.company ? `<div class="sub">${escHtml(e.company)}</div>` : ''}${e.summary ? `<p>${escHtml(e.summary)}</p>` : ''}</div>`).join('')
    : '';
  const eduHtml = cv.education?.length
    ? cv.education.map((e) => `<div class="item"><div class="row"><strong>${escHtml(e.degree || e.school)}</strong><span>${escHtml(e.period || '')}</span></div>${e.degree && e.school ? `<div class="sub">${escHtml(e.school)}</div>` : ''}</div>`).join('')
    : '';
  const skillsHtml = cv.skills?.length ? `<div class="chips">${cv.skills.map((s) => `<span>${escHtml(s)}</span>`).join('')}</div>` : '';
  const projHtml = cv.projects?.length
    ? cv.projects.map((p) => `<div class="item"><strong>${escHtml(p.name)}</strong>${p.goal ? `<p>${escHtml(p.goal)}</p>` : ''}</div>`).join('')
    : '';
  const winsHtml = cv.wins?.length
    ? `<ul>${cv.wins.map((w) => `<li><strong>${escHtml(w.title)}</strong>${w.detail ? ` — ${escHtml(w.detail)}` : ''}</li>`).join('')}</ul>`
    : '';
  const coursesHtml = cv.courses?.length
    ? `<div class="chips">${cv.courses.map((c) => `<span>${escHtml(c.name)}${c.pct === 100 ? ' ✓' : ''}</span>`).join('')}</div>`
    : '';
  const certHtml = cv.certifications?.length
    ? `<ul>${cv.certifications.map((c) => `<li>${escHtml([c.name, c.issuer, c.date].filter(Boolean).join(' · '))}</li>`).join('')}</ul>`
    : '';
  const langHtml = cv.languages?.length
    ? `<p>${cv.languages.map((l) => `${escHtml(l.name)}${l.level ? ` (${escHtml(l.level)})` : ''}`).join(' · ')}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Currículo — ${escHtml(cv.name)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #111827; line-height: 1.5; max-width: 780px; margin: 0 auto; padding: 24px; background: #fff; }
  header { padding-bottom: 14px; margin-bottom: 18px; border-bottom: ${isModern ? '3px solid #0f766e' : '1px solid #d1d5db'}; }
  h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; color: #0f172a; }
  .headline { font-size: 14px; color: ${isModern ? '#0f766e' : '#374151'}; font-weight: 600; margin-top: 4px; }
  .contact { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: #4b5563; margin-top: 8px; }
  .badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .badges span { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #f0fdfa; border: 1px solid #99f6e4; color: #0f766e; font-weight: 600; }
  section { margin-bottom: 16px; break-inside: avoid; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: ${isModern ? '#0f766e' : '#111827'}; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; margin: 0 0 8px; }
  .item { margin-bottom: 10px; }
  .row { display: flex; justify-content: space-between; gap: 12px; font-size: 14px; }
  .row span { font-size: 12px; color: #6b7280; white-space: nowrap; }
  .sub { font-size: 12.5px; color: #4b5563; font-weight: 500; }
  p { margin: 4px 0 0; font-size: 13px; color: #374151; white-space: pre-line; }
  ul { margin: 0; padding-left: 18px; font-size: 13px; color: #374151; }
  li { margin-bottom: 4px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips span { font-size: 12px; padding: 3px 9px; border-radius: 6px; background: #f3f4f6; color: #1f2937; }
</style>
</head>
<body>
  <header>
    <h1>${escHtml(cv.name)}</h1>
    ${cv.headline ? `<div class="headline">${escHtml(cv.headline)}</div>` : ''}
    ${contact.length ? `<div class="contact">${contact.map((c) => `<span>${escHtml(c)}</span>`).join('')}</div>` : ''}
    ${cv.accessibilityBadges?.length ? `<div class="badges">${cv.accessibilityBadges.map((b) => `<span>${escHtml(b)}</span>`).join('')}</div>` : ''}
  </header>
  ${sec('Resumo', cv.about ? `<p>${escHtml(cv.about)}</p>` : '')}
  ${sec('Experiência', expHtml)}
  ${sec('Formação', eduHtml)}
  ${sec('Competências', skillsHtml)}
  ${sec('Projetos', projHtml)}
  ${sec('Conquistas e Resultados', winsHtml)}
  ${sec('Cursos', coursesHtml)}
  ${sec('Certificações', certHtml)}
  ${sec('Idiomas', langHtml)}
</body>
</html>`;
}

/**
 * Preview visual fiel de folha de currículo para renderização inline no app (tabs e modal).
 * Suporta os estilos `modern`, `minimal` e `editorial` e foto opcional.
 */
export function renderResumePreviewHtml(cv = {}, template = 'modern', { avatarUrl = '' } = {}) {
  const tpl = ['modern', 'minimal', 'editorial'].includes(template) ? template : 'modern';
  const contact = [cv.location, cv.email, cv.phone, cv.linkedinUrl, cv.portfolioUrl].filter(Boolean);
  const safeAvatar = /^(data:image\/(png|jpeg|jpg|webp|gif);base64,|https?:\/\/)/i.test(String(avatarUrl || '').trim())
    ? String(avatarUrl).trim()
    : '';
  const sec = (title, body) => (body
    ? `<section class="cv-sheet-sec"><h3>${escHtml(title)}</h3>${body}</section>`
    : '');

  const expHtml = cv.experiences?.length
    ? cv.experiences.map((e) => `
      <div class="cv-sheet-item">
        <div class="cv-sheet-row"><strong>${escHtml(e.role)}</strong><span>${escHtml(e.period || '')}</span></div>
        ${e.company ? `<div class="cv-sheet-sub">${escHtml(e.company)}</div>` : ''}
        ${e.summary ? `<p>${escHtml(e.summary)}</p>` : ''}
      </div>`).join('')
    : '';
  const eduHtml = cv.education?.length
    ? cv.education.map((e) => `
      <div class="cv-sheet-item">
        <div class="cv-sheet-row"><strong>${escHtml(e.degree || e.school)}</strong><span>${escHtml(e.period || '')}</span></div>
        ${e.degree && e.school ? `<div class="cv-sheet-sub">${escHtml(e.school)}</div>` : ''}
      </div>`).join('')
    : '';
  const skillsHtml = cv.skills?.length
    ? `<div class="cv-sheet-chips">${cv.skills.map((s) => `<span>${escHtml(s)}</span>`).join('')}</div>`
    : '';
  const projHtml = cv.projects?.length
    ? cv.projects.map((p) => `<div class="cv-sheet-item"><strong>${escHtml(p.name)}</strong>${p.goal ? `<p>${escHtml(p.goal)}</p>` : ''}</div>`).join('')
    : '';
  const winsHtml = cv.wins?.length
    ? `<ul class="cv-sheet-list">${cv.wins.map((w) => `<li><strong>${escHtml(w.title)}</strong>${w.detail ? ` — ${escHtml(w.detail)}` : ''}</li>`).join('')}</ul>`
    : '';
  const coursesHtml = cv.courses?.length
    ? `<div class="cv-sheet-chips">${cv.courses.map((c) => `<span>${escHtml(c.name)}${c.pct === 100 ? ' ✓' : ''}</span>`).join('')}</div>`
    : '';
  const certHtml = cv.certifications?.length
    ? `<ul class="cv-sheet-list">${cv.certifications.map((c) => `<li>${escHtml([c.name, c.issuer, c.date].filter(Boolean).join(' · '))}</li>`).join('')}</ul>`
    : '';
  const langHtml = cv.languages?.length
    ? `<p>${cv.languages.map((l) => `${escHtml(l.name)}${l.level ? ` (${escHtml(l.level)})` : ''}`).join(' · ')}</p>`
    : '';
  const hasContent = Boolean(cv.about || expHtml || eduHtml || skillsHtml || projHtml || winsHtml || coursesHtml || certHtml || langHtml);

  return `
    <article class="cv-sheet is-${tpl}" aria-label="Pré-visualização do currículo">
      <header class="cv-sheet-head">
        ${safeAvatar ? `<img class="cv-sheet-avatar" src="${escHtml(safeAvatar)}" alt="">` : ''}
        <div class="cv-sheet-id">
          <h2>${escHtml(cv.name || 'Seu Nome')}</h2>
          ${cv.headline ? `<div class="cv-sheet-headline">${escHtml(cv.headline)}</div>` : ''}
          ${contact.length ? `<div class="cv-sheet-contact">${contact.map((c) => `<span>${escHtml(c)}</span>`).join('')}</div>` : ''}
          ${cv.accessibilityBadges?.length ? `<div class="cv-sheet-badges">${cv.accessibilityBadges.map((b) => `<span>${escHtml(b)}</span>`).join('')}</div>` : ''}
        </div>
      </header>
      ${hasContent ? `
        ${sec('Resumo', cv.about ? `<p>${escHtml(cv.about)}</p>` : '')}
        ${sec('Experiência', expHtml)}
        ${sec('Formação', eduHtml)}
        ${sec('Competências', skillsHtml)}
        ${sec('Projetos', projHtml)}
        ${sec('Conquistas', winsHtml)}
        ${sec('Cursos', coursesHtml)}
        ${sec('Certificações', certHtml)}
        ${sec('Idiomas', langHtml)}
      ` : '<p class="cv-sheet-empty">Preencha seu perfil profissional em Carreira para visualizar seu currículo aqui.</p>'}
    </article>`;
}

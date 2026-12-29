/**
 * Parser 100% puro e offline para importação de perfil do LinkedIn
 * (CSVs da exportação oficial do LinkedIn e/ou texto colado do perfil / PDF).
 */

export const EMPTY_CAREER_PROFILE = {
  name: '',
  headline: '',
  location: '',
  status: 'Focado no momento atual',
  about: '',
  email: '',
  phone: '',
  linkedinUrl: '',
  portfolioUrl: '',
  experiences: [],
  education: [],
  skills: [],
  certifications: [],
  languages: []
};

export const CAREER_STATUSES = [
  'Aberto a oportunidades',
  'Focado no momento atual',
  'Disponível para freelance',
  'Em transição de carreira',
  'Estudando / Recém-formado'
];

export function normalizeCareerProfile(raw = {}) {
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    ...EMPTY_CAREER_PROFILE,
    name: String(p.name || '').trim(),
    headline: String(p.headline || '').trim(),
    location: String(p.location || '').trim(),
    status: String(p.status || EMPTY_CAREER_PROFILE.status).trim(),
    about: String(p.about || '').trim(),
    email: String(p.email || '').trim(),
    phone: String(p.phone || '').trim(),
    linkedinUrl: String(p.linkedinUrl || '').trim(),
    portfolioUrl: String(p.portfolioUrl || '').trim(),
    experiences: Array.isArray(p.experiences) ? p.experiences.filter((x) => x && x.role) : [],
    education: Array.isArray(p.education) ? p.education.filter((x) => x && (x.school || x.degree)) : [],
    skills: Array.isArray(p.skills) ? [...new Set(p.skills.map((s) => String(s || '').trim()).filter(Boolean))] : [],
    certifications: Array.isArray(p.certifications) ? p.certifications.filter((x) => x && x.name) : [],
    languages: Array.isArray(p.languages) ? p.languages.filter((x) => x && x.name) : []
  };
}

/** Parser CSV compatível com RFC-4180 (suporta aspas, vírgulas internas e quebras de linha). */
export function parseCsv(text = '') {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  return rows.slice(1).map((cols) => {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] || ''; });
    return obj;
  });
}

const pick = (row, keys) => {
  for (const k of keys) {
    if (row[k]) return String(row[k]).trim();
  }
  return '';
};

/** Interpreta um mapa `{ [filename]: csvContent }` vindo da exportação oficial do LinkedIn. */
export function parseLinkedInCsvFiles(filesMap = {}, makeId = (p, i) => `${p}_${i}`) {
  const out = normalizeCareerProfile({});
  Object.entries(filesMap || {}).forEach(([rawName, content]) => {
    const name = String(rawName || '').toLowerCase();
    const rows = parseCsv(content);
    if (!rows.length) return;

    if (name.includes('profile')) {
      const r = rows[0];
      const full = [pick(r, ['first name', 'nome']), pick(r, ['last name', 'sobrenome'])].filter(Boolean).join(' ');
      if (full) out.name = full;
      out.headline = pick(r, ['headline', 'título']) || out.headline;
      out.about = pick(r, ['summary', 'resumo', 'sobre']) || out.about;
      out.location = pick(r, ['geo location', 'location', 'localidade']) || out.location;
    } else if (name.includes('position')) {
      rows.forEach((r, i) => {
        const role = pick(r, ['title', 'cargo']);
        if (!role) return;
        const company = pick(r, ['company name', 'empresa']);
        const start = pick(r, ['started on', 'início']);
        const end = pick(r, ['finished on', 'término']);
        out.experiences.push({
          id: makeId('exp', i),
          role,
          company,
          period: [start, end || (start ? 'Atual' : '')].filter(Boolean).join(' – '),
          current: !end && !!start,
          summary: pick(r, ['description', 'descrição'])
        });
      });
    } else if (name.includes('education')) {
      rows.forEach((r, i) => {
        const school = pick(r, ['school name', 'instituição']);
        const degree = pick(r, ['degree name', 'formação', 'curso']);
        if (!school && !degree) return;
        const start = pick(r, ['start date', 'início']);
        const end = pick(r, ['end date', 'término']);
        out.education.push({
          id: makeId('edu', i),
          school,
          degree,
          period: [start, end].filter(Boolean).join(' – ')
        });
      });
    } else if (name.includes('skill')) {
      rows.forEach((r) => {
        const s = pick(r, ['name', 'nome', 'skill']);
        if (s && !out.skills.includes(s)) out.skills.push(s);
      });
    } else if (name.includes('certif')) {
      rows.forEach((r, i) => {
        const cert = pick(r, ['name', 'nome']);
        if (!cert) return;
        out.certifications.push({
          id: makeId('cert', i),
          name: cert,
          issuer: pick(r, ['authority', 'emissor', 'organization']),
          date: pick(r, ['started on', 'data'])
        });
      });
    } else if (name.includes('language')) {
      rows.forEach((r, i) => {
        const lang = pick(r, ['name', 'idioma']);
        if (!lang) return;
        out.languages.push({
          id: makeId('lang', i),
          name: lang,
          level: pick(r, ['proficiency', 'nível'])
        });
      });
    }
  });
  return out;
}

const SECTION_PATTERNS = [
  ['about', /^(sobre|resumo|about|summary)$/i],
  ['experiences', /^(experi[eê]ncia|experience)$/i],
  ['education', /^(forma[cç][aã]o(\s+acad[eê]mica)?|education)$/i],
  ['skills', /^(compet[eê]ncias|habilidades|principais\s+compet[eê]ncias|skills|top\s+skills)$/i],
  ['certifications', /^(licen[cç]as\s+e\s+certificados|certifica[cç][oõ]es|certifications|licenses\s+&\s+certifications)$/i],
  ['languages', /^(idiomas|languages)$/i]
];

const PERIOD_RE = /(\b(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez|feb|apr|may|aug|sep|oct|dec)\b\.?\s*\d{4}|\b(?:19|20)\d{2}\b).*(?:[-–]|at[eé]|present|atual)/i;

/** Parser heurístico de texto colado do perfil ou PDF do LinkedIn. */
export function parseLinkedInText(rawText = '', makeId = (p, i) => `${p}_${i}`) {
  const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = normalizeCareerProfile({});
  if (!lines.length) return out;

  const sections = { header: [], about: [], experiences: [], education: [], skills: [], certifications: [], languages: [] };
  let cur = 'header';
  for (const line of lines) {
    const match = SECTION_PATTERNS.find(([, re]) => re.test(line));
    if (match) { cur = match[0]; continue; }
    sections[cur].push(line);
  }

  // Cabeçalho: Nome, Headline, Localidade, links/email
  const headerClean = [];
  sections.header.forEach((l) => {
    const emailM = l.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    if (emailM && !out.email) { out.email = emailM[0]; return; }
    if (/linkedin\.com\/in\//i.test(l)) { out.linkedinUrl = /^https?:\/\//i.test(l) ? l : `https://${l}`; return; }
    headerClean.push(l);
  });
  if (headerClean[0]) out.name = headerClean[0].slice(0, 80);
  if (headerClean[1]) out.headline = headerClean[1].slice(0, 140);
  if (headerClean[2] && headerClean[2].length <= 80) out.location = headerClean[2];

  if (sections.about.length) out.about = sections.about.join('\n').slice(0, 1500);

  // Experiências: agrupa blocos quando encontra linha com período (ex: "jan 2022 - atual")
  let expBuf = [];
  const flushExp = () => {
    if (!expBuf.length) return;
    const pIdx = expBuf.findIndex((l) => PERIOD_RE.test(l));
    if (pIdx >= 0) {
      const role = expBuf[0] || '';
      const company = pIdx >= 2 ? expBuf[1] : '';
      const period = expBuf[pIdx];
      const summary = expBuf.slice(pIdx + 1).join(' ');
      if (role) out.experiences.push({ id: makeId('exp', out.experiences.length), role, company, period, current: /atual|present/i.test(period), summary });
    } else if (expBuf[0]) {
      out.experiences.push({ id: makeId('exp', out.experiences.length), role: expBuf[0], company: expBuf[1] || '', period: '', current: false, summary: expBuf.slice(2).join(' ') });
    }
    expBuf = [];
  };
  sections.experiences.forEach((l) => {
    if (PERIOD_RE.test(l) && expBuf.some((x) => PERIOD_RE.test(x))) {
      const carry = expBuf.length >= 2 ? expBuf.splice(-2) : expBuf.splice(-1);
      flushExp();
      expBuf = [...carry, l];
    } else {
      expBuf.push(l);
    }
  });
  flushExp();

  // Formação
  for (let i = 0; i < sections.education.length; i += 2) {
    const school = sections.education[i];
    const degree = sections.education[i + 1] || '';
    if (school) out.education.push({ id: makeId('edu', out.education.length), school, degree, period: '' });
  }

  // Skills (aceita linhas separadas ou itens com · / ,)
  sections.skills.forEach((l) => {
    l.split(/[·•,|]/).map((s) => s.trim()).filter((s) => s && s.length <= 48).forEach((s) => {
      if (!out.skills.includes(s)) out.skills.push(s);
    });
  });

  // Certificações
  sections.certifications.forEach((l, i) => {
    out.certifications.push({ id: makeId('cert', i), name: l.slice(0, 100), issuer: '', date: '' });
  });

  // Idiomas
  sections.languages.forEach((l, i) => {
    const [name, level = ''] = l.split(/[-–:·]/).map((x) => x.trim());
    if (name) out.languages.push({ id: makeId('lang', i), name, level });
  });

  return out;
}

/** Mescla dados importados no perfil atual sem duplicar itens existentes. */
export function mergeLinkedInData(currentRaw, importedRaw) {
  const cur = normalizeCareerProfile(currentRaw);
  const imp = normalizeCareerProfile(importedRaw);
  const next = structuredClone(cur);
  const added = { experiences: 0, education: 0, skills: 0, certifications: 0, languages: 0 };

  ['name', 'headline', 'location', 'about', 'email', 'phone', 'linkedinUrl', 'portfolioUrl'].forEach((k) => {
    if (imp[k] && !next[k]) next[k] = imp[k];
  });

  const hasExp = new Set(next.experiences.map((e) => `${e.role}|${e.company}`.toLowerCase()));
  imp.experiences.forEach((e) => {
    const k = `${e.role}|${e.company}`.toLowerCase();
    if (!hasExp.has(k)) { hasExp.add(k); next.experiences.push(e); added.experiences++; }
  });

  const hasEdu = new Set(next.education.map((e) => `${e.school}|${e.degree}`.toLowerCase()));
  imp.education.forEach((e) => {
    const k = `${e.school}|${e.degree}`.toLowerCase();
    if (!hasEdu.has(k)) { hasEdu.add(k); next.education.push(e); added.education++; }
  });

  const hasSkill = new Set(next.skills.map((s) => s.toLowerCase()));
  imp.skills.forEach((s) => {
    if (!hasSkill.has(s.toLowerCase())) { hasSkill.add(s.toLowerCase()); next.skills.push(s); added.skills++; }
  });

  const hasCert = new Set(next.certifications.map((c) => c.name.toLowerCase()));
  imp.certifications.forEach((c) => {
    if (!hasCert.has(c.name.toLowerCase())) { hasCert.add(c.name.toLowerCase()); next.certifications.push(c); added.certifications++; }
  });

  const hasLang = new Set(next.languages.map((l) => l.name.toLowerCase()));
  imp.languages.forEach((l) => {
    if (!hasLang.has(l.name.toLowerCase())) { hasLang.add(l.name.toLowerCase()); next.languages.push(l); added.languages++; }
  });

  return { next, added };
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeLinkedInData, parseCsv, parseLinkedInCsvFiles, parseLinkedInText } from '../../www/js/services/models/linkedinImport.js';
import { buildResumeData, renderResumeHtml, renderResumeText } from '../../www/js/services/models/resumeBuilder.js';

test('linkedinImport: lê CSVs oficiais com aspas e mescla sem duplicar', () => {
  const rows = parseCsv('First Name,Last Name,Headline,Summary\n"Ana","Silva","Dev Front-end, UX","Amo criar apps, inclusive offline."');
  assert.equal(rows[0].headline, 'Dev Front-end, UX');

  const parsed = parseLinkedInCsvFiles({
    'Profile.csv': 'First Name,Last Name,Headline,Geo Location,Summary\nAna,Silva,Engenheira de Software,Curitiba,Focada em produto',
    'Positions.csv': 'Company Name,Title,Started On,Finished On,Description\nHollow Labs,Front-end,Jan 2023,,App offline',
    'Education.csv': 'School Name,Degree Name,Start Date,End Date\nUFPR,Ciência da Computação,2019,2023',
    'Skills.csv': 'Name\nJavaScript\nAcessibilidade',
    'Languages.csv': 'Name,Proficiency\nInglês,Fluente'
  });
  assert.equal(parsed.name, 'Ana Silva');
  assert.equal(parsed.experiences.length, 1);
  assert.equal(parsed.education.length, 1);
  assert.deepEqual(parsed.skills, ['JavaScript', 'Acessibilidade']);

  const m1 = mergeLinkedInData({}, parsed);
  assert.equal(m1.added.experiences, 1);
  assert.equal(m1.added.skills, 2);
  const m2 = mergeLinkedInData(m1.next, parsed);
  assert.equal(m2.added.experiences, 0, 'segunda importação não duplica');
  assert.equal(m2.added.skills, 0);
});

test('linkedinImport: interpreta texto colado do perfil/PDF do LinkedIn', () => {
  const raw = `
    João Pereira
    Designer de Produto
    São Paulo, Brasil
    joao@exemplo.com
    linkedin.com/in/joaopereira

    Sobre
    Designer focado em acessibilidade.

    Experiência
    Product Designer
    Estúdio Sol
    jan 2022 - atual
    Liderança do design system.

    Formação acadêmica
    USP
    Design Digital

    Competências
    Figma · Design System · Acessibilidade

    Idiomas
    Inglês - Avançado
  `;
  const p = parseLinkedInText(raw);
  assert.equal(p.name, 'João Pereira');
  assert.equal(p.email, 'joao@exemplo.com');
  assert.equal(p.linkedinUrl, 'https://linkedin.com/in/joaopereira');
  assert.equal(p.experiences.length, 1);
  assert.equal(p.experiences[0].company, 'Estúdio Sol');
  assert.deepEqual(p.skills, ['Figma', 'Design System', 'Acessibilidade']);
  assert.equal(p.languages[0].name, 'Inglês');
});

test('resumeBuilder: monta currículo integrando Carreira, Projetos, Cursos e badges PCD opcionais', () => {
  const fakeState = {
    profile: { name: 'Luna' },
    userCity: 'Curitiba',
    projects: [{ name: 'HollowOS', goal: 'App offline', status: 'Ativo' }],
    courses: [{ name: 'Japonês', subjects: [{ totalLessons: 10, completedLessons: 10 }] }],
    mods: {
      eu: { profile: { badges: [{ id: 'b1', label: 'Autismo (TEA)', category: 'neuro', pinned: true }, { id: 'b2', label: 'Criativo', category: 'sims' }] } },
      carreira: {
        profile: { headline: 'Desenvolvedora Web', skills: ['JavaScript', 'CSS'], experiences: [{ role: 'Dev', company: 'Studio', period: '2024 – Atual', summary: 'Frontend' }] },
        wins: [{ title: 'Lançou v7', date: '2026-06-01', detail: '100% offline' }]
      }
    }
  };
  const withoutPcd = buildResumeData(fakeState, { includeAccessibility: false });
  assert.equal(withoutPcd.accessibilityBadges.length, 0);

  const withPcd = buildResumeData(fakeState, { includeAccessibility: true });
  assert.deepEqual(withPcd.accessibilityBadges, ['Autismo (TEA)']);
  const txt = renderResumeText(withPcd);
  assert.ok(txt.includes('LUNA') && txt.includes('HollowOS') && txt.includes('Autismo (TEA)'));
  const html = renderResumeHtml(withPcd, 'modern');
  assert.ok(html.includes('<!DOCTYPE html>') && html.includes('Desenvolvedora Web') && html.includes('Japonês ✓'));
});

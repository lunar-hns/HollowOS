import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalSpeechScript, sanitizeAiCuration } from '../../www/js/services/news.js';

const SAMPLE_ITEMS = [
  { category: 'Tecnologia', title: '<b>Novo modelo aberto</b> lançado https://exemplo.com/a', snippet: 'Roda direto no celular.', source: 'Canaltech', pubDate: new Date().toISOString() },
  { category: 'Economia', title: 'Inflação fecha abaixo do esperado no trimestre', snippet: 'Dados divulgados hoje.', source: 'G1', pubDate: new Date().toISOString() },
  { category: 'Ciência', title: 'Telescópio registra nova galáxia distante', snippet: 'Imagem impressiona astrônomos.', source: 'Folha', pubDate: new Date().toISOString() }
];

test('news AI: buildLocalSpeechScript inclui cidade/clima e limpa HTML e URLs', () => {
  const script = buildLocalSpeechScript(SAMPLE_ITEMS, 'Curitiba, PR', { temp: 21, label: 'parcialmente nublado', rainProb: 30 });
  assert.ok(script.length >= 4);
  assert.ok(script[0].text.includes('Curitiba'));
  assert.ok(script[0].text.includes('21 graus'));
  const joined = script.map((s) => s.text).join(' ');
  assert.equal(joined.includes('<b>'), false);
  assert.equal(joined.includes('https://'), false);
});

test('news AI: sanitizeAiCuration filtra índices inválidos, duplicados e sanitiza textos', () => {
  const res = sanitizeAiCuration({
    highlights: [
      { idx: 0, tag: '<b>IA</b>', reason: 'Impacto direto em apps offline https://x.com' },
      { idx: 0, tag: 'Dup', reason: 'Duplicado deve sumir' },
      { idx: 99, tag: 'Inválido', reason: 'Fora do array' },
      { idx: 2, tag: 'Espaço', reason: 'Descoberta relevante' }
    ],
    script: [
      { title: 'Abertura', text: 'Olá, segue o resumo!' },
      { title: '', text: '   ' },
      { title: 'Tecnologia', text: 'Novo modelo aberto foi lançado.' }
    ]
  }, SAMPLE_ITEMS);

  assert.equal(res.highlights.length, 2);
  assert.equal(res.highlights[0].idx, 0);
  assert.equal(res.highlights[0].tag, 'IA');
  assert.equal(res.highlights[0].reason.includes('https://'), false);
  assert.equal(res.highlights[1].idx, 2);
  assert.equal(res.script.length, 2);
});

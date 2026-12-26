/** Lista dos módulos da Vida, registrada em app.js. */
import { dinheiroModule } from './dinheiro.js';
import { casaModule } from './casa.js';
import { saudeModule } from './saude.js';
import { autocuidadoModule } from './autocuidado.js';
import { petModule } from './pet.js';
import { viagensModule } from './viagens.js';
import { relacoesModule } from './relacoes.js';
import { euModule } from './eu.js';
import { carreiraModule } from './carreira.js';
import { bibliotecaModule } from './biblioteca.js';
import { conquistasModule } from './conquistas.js';
import { estudosModule } from '../estudos.js';

export const LIFE_MODULES = [
  dinheiroModule,
  casaModule,
  saudeModule,
  autocuidadoModule,
  petModule,
  viagensModule,
  relacoesModule,
  euModule,
  carreiraModule,
  bibliotecaModule,
  conquistasModule,
  estudosModule // sem página na Vida: só leva provas e cartões para o dia e a agenda
];

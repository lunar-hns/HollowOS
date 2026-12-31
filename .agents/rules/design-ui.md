---
trigger: glob
globs: "*.css, *.scss, *.html, *.jsx, *.tsx, *.vue, *.svelte"
---

# Diretrizes de Design e UI

## 1. Preservação de Layout (Edição Cirúrgica)
- Nunca redesenhe a página inteira, troque a paleta ou altere a estrutura global quando o pedido for um ajuste pontual.
- Reutilize obrigatoriamente os tokens, variáveis CSS, classes de tema e componentes já existentes no projeto antes de criar estilos novos.

## 2. Hierarquia e Anti-Genérico
- Evite estética genérica de IA: sem gradientes excessivos, sombras pesadas desnecessárias, cards dentro de cards ou textos de preenchimento.
- Priorize hierarquia visual clara (contraste, espaçamento consistente em múltiplos de 4px/8px e no máximo 2 níveis de destaque por tela).
- Mantenha a interface limpa e funcional, reduzindo rolagem desnecessária e excesso de elementos competindo por atenção.

## 3. Responsividade e Acabamento
- Pense mobile-first: evite overflow horizontal, garanta áreas de toque confortáveis (mínimo 44x44px) e verifique contraste de texto sobre fundos translúcidos ou imagens.
- Sempre trate estados reais de interface: vazio (*empty*), carregando (*loading*), erro e foco/hover.

## 4. Verificação Visual
- Após alterações visuais relevantes, inspecione o resultado renderizado (via `/browser`, quando disponível) em viewport mobile e desktop antes de encerrar.

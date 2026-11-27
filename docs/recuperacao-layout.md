# Recuperação do mapa de ônibus

## Causa do erro de carregamento

Em 26/11/2026, a inspeção somente leitura mostrou `Trips` e a migration de viagens, mas não `Passengers` nem `PassengerAttachments`. A tela chamava `GET /api/trips/:id/passengers`; a tabela ausente provocava erro 500 e a mensagem genérica. A migration de passageiros foi aplicada sem excluir registros. A viagem existente permaneceu no banco.

## Decisões arquiteturais

- `BusTemplates` e `BusTemplateItems` guardam a base de modelos reutilizáveis. `TripBusLayouts` guarda uma cópia JSONB independente por viagem. A ocupação continua em `Passengers` nesta etapa, com unicidade por viagem e número de poltrona.
- `GET /api/trips/:id/bus-layout` cria e salva o layout genérico apenas na primeira leitura de viagens existentes; `PUT` valida e salva a configuração física. Esse provisionamento na leitura é uma medida de compatibilidade para viagens anteriores à nova migration e deve migrar para o fluxo de criação da viagem quando o cadastro de modelos estiver pronto.
- O layout genérico usa colunas de poltronas 2 + corredor + 2, com posições de entrada, motorista, escada em ônibus de dois pisos e estruturas no fundo. É um ponto de partida editável, não um croqui universal.
- Os pisos são indexados por 0 (inferior) e 1 (superior). Números de poltrona são únicos dentro do layout. O editor inicial permite alterar posição e número dos itens existentes. Ainda não permite criar/remover itens, mudar a distribuição entre pisos ou escolher e duplicar modelos cadastrados.
- A capacidade mínima de novos cadastros é 40. A capacidade pode permanecer indefinida. Viagens existentes são preservadas. Uma viagem com layout salvo não pode mudar a capacidade pelo formulário atual; será necessário um fluxo de ajuste de layout e capacidade em conjunto.
- O croqui de 64 lugares não foi encontrado no repositório. Ele não foi inventado nem cadastrado como modelo predefinido; seu cadastro fiel depende do arquivo original.

## Próximas etapas

1. Criar API e interface de cadastro, edição, duplicação e seleção de modelos reutilizáveis. Copiar o modelo para `TripBusLayouts` ao vinculá-lo à viagem.
2. Permitir adicionar, excluir e reposicionar estruturas e poltronas, alterar a quantidade por piso e validar o layout completo antes de salvar.
3. Separar alocação de passageiros em entidade própria, incluindo reserva e bloqueio, com migração segura dos registros atuais.
4. Testar simultaneidade e integridade das transações com PostgreSQL isolado; ampliar testes de acessibilidade, teclado e interface responsiva.
5. Conferir o croqui de 64 lugares e cadastrar sua numeração e disposição exatas como modelo específico.

## Dados e encoding

O HTML declara UTF-8 e as respostas JSON verificadas retornam `application/json; charset=utf-8`. Foi corrigido mojibake gravado em `TripDetailsView.vue`. A inspeção do destino da viagem existente não encontrou marcadores comuns de mojibake. Nenhuma linha do banco foi alterada para reparar texto; antes de qualquer correção futura, exportar os IDs afetados, revisar os valores originais e aplicar alterações transacionais individualizadas.

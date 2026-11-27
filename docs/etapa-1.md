# Dona Rota — etapa 1

## Visão geral e escopo
Sistema web para organizar viagens de excursão. Nesta etapa, somente viagens são cadastradas, consultadas, editadas e excluídas logicamente. Passageiros, assentos individuais, reservas, pagamentos, autenticação e recuperação de viagens ficam para etapas futuras. Sem autenticação, executar apenas em ambiente controlado de desenvolvimento.

## Requisitos funcionais
| ID | Requisito |
|---|---|
| RF01 | Consultar a API para identificar viagens ativas. |
| RF02 | Mostrar o formulário inicial quando não houver viagens. |
| RF03 | Criar viagem com dados parciais ou ausentes. |
| RF04 | Persistir no PostgreSQL. |
| RF05 | Mudar a página inicial após o primeiro cadastro. |
| RF06 | Permitir várias viagens. |
| RF07 | Listar viagens ativas. |
| RF08 | Consultar detalhes. |
| RF09 | Editar dados. |
| RF10 | Completar dados ausentes. |
| RF11 | Cancelar edição sem persistir. |
| RF12 | Excluir logicamente. |
| RF13 | Confirmar exclusão na interface. |
| RF14 | Ocultar excluídas das consultas normais. |
| RF15 | Mostrar carregamento, sucesso e erro. |
| RF16 | Preservar registros após reinício. |
| RF17 | Voltar ao início vazio após excluir a última viagem. |

## Requisitos não funcionais
Interface responsiva, em português simples, com HTML semântico, labels visíveis, foco perceptível, navegação por teclado, mensagens associadas e diálogo acessível. Buscar WCAG 2.2 AA. Requisições repetidas são bloqueadas durante gravação; erros preservam o formulário. Código separado por responsabilidade e testes automatizados.

## Regras de negócio
| ID | Regra |
|---|---|
| RN01 | Os quatro campos são opcionais e ausências são `NULL`. |
| RN02 | Assentos, quando informados, são inteiro positivo. |
| RN03 | Meta, quando informada, é não negativa com até duas casas decimais. |
| RN04 | Data informada deve existir no calendário; datas passadas são permitidas. |
| RN05 | ID único é gerado pelo banco. |
| RN06 | Sucesso só é mostrado depois de resposta positiva da API. |
| RN07 | PATCH omite campos inalterados; `null` limpa o campo. |
| RN08 | A exclusão exige confirmação explícita na interface. |
| RN09 | Consultas comuns ignoram registros excluídos. |
| RN10 | Valor monetário usa `DECIMAL(12,2)`; API o devolve como string decimal. |

## Dados e arquitetura
`Trip`: `id INTEGER` (PK), `destination STRING(255) NULL`, `travelDate DATEONLY NULL`, `seatCapacity INTEGER NULL`, `fundraisingGoal DECIMAL(12,2) NULL`, `createdAt DATE`, `updatedAt DATE`, `deletedAt DATE NULL`. O modelo Sequelize usa `paranoid: true`. A migration versionada cria a tabela sem `sync({ force: true })`. Routes mapeiam URLs, controllers tratam HTTP, service valida e executa regras, model representa os dados. Middleware central padroniza erros. No frontend, views controlam navegação, `TripForm` é reutilizado e `tripsApi` centraliza HTTP.

## Contrato da API
| Método e rota | Sucesso | Erros |
|---|---|---|
| GET `/api/health` | 200 `{status:"ok",message:"Backend funcionando"}` | — |
| POST `/api/trips` | 201 viagem | 400 validação |
| GET `/api/trips` | 200 lista de viagens ativas | 500 |
| GET `/api/trips/:id` | 200 viagem | 400 ID, 404 ausente |
| PATCH `/api/trips/:id` | 200 viagem | 400 validação, 404 ausente |
| DELETE `/api/trips/:id` | 204 sem corpo | 400 ID, 404 ausente |

Erros têm formato `{ "error": { "code": "...", "message": "...", "details": { ... } } }`. Datas são strings `AAAA-MM-DD`; valores monetários são strings decimais. Campos desconhecidos são rejeitados.

## Navegação e aceitação
Início vazio → formulário → detalhes; início com viagens → criar ou listar → detalhes → editar ou confirmar exclusão. Edição cancelada preserva os dados; exclusão cancelada não envia DELETE. Após DELETE confirmado, a lista é recarregada; o início consulta a API e exibe o formulário se não restarem viagens. Critérios: todos os fluxos RF01–RF17, validações RN01–RN10, responsividade, feedback e testes executados.

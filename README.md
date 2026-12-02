# Dona Rota

Sistema web de organização de excursões. A etapa 1 gerencia viagens com dados opcionais, edição e exclusão lógica. Veja [requisitos e decisões](docs/etapa-1.md).

## Requisitos

- Node.js 20.19+ ou 22.12+
- PostgreSQL local

Sem autenticação nesta etapa: use somente em ambiente controlado de desenvolvimento e não exponha endpoints de escrita publicamente.

## Preparar o banco

Crie um banco PostgreSQL e um usuário com permissão para criar tabelas. No diretório `backend`, copie `.env.example` para `.env` e ajuste `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` e `PORT`. O exemplo não contém credenciais reais.

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm run migrate
npm run dev
```

A migration é idempotente e registrada em `SchemaMigrations`. Não use `sequelize.sync({ force: true })`. A API fica em `http://localhost:3000/api/health` por padrão.

## Iniciar a interface

Em outro terminal:

```powershell
cd frontend
npm install
npm run dev
```

Abra o endereço mostrado pelo Vite, normalmente `http://localhost:5173`. O proxy encaminha `/api` para a porta 3000.

## Testes e build

```powershell
cd backend
npm test
cd ../frontend
npm test
npm run build
```

Os testes de integração com PostgreSQL exigem um banco de teste isolado; não execute testes que alterem dados no banco de desenvolvimento.

## Etapa 2: assentos e passageiros

Na página de uma viagem, abra **Ver assentos**. A capacidade da viagem define quantos quadrados aparecem; se estiver vazia, use **Editar viagem**. Assento livre abre o cadastro. Assento ocupado mostra os dados, fotos e ações de editar, mover ou remover. A opção **Mover para outro assento** aceita número digitado ou seleção no mapa; arrastar também funciona. Se o destino estiver ocupado, os dois passageiros trocam de lugar.

Os dados do passageiro incluem telefone, contato de emergência que não viajará e valor que falta pagar. Fotos JPG, PNG e WebP de até 5 MB ficam no PostgreSQL. A listagem retorna somente metadados; a imagem é obtida pela rota individual. A interface mantém o formulário e fotos pendentes quando ocorre erro. Se houver falha após o cadastro e durante um anexo, o cadastro já estará salvo e a próxima tentativa atualiza o mesmo passageiro.

Execute `npm run migrate` no backend após atualizar o código. A migration `202611230001-create-passengers` cria `Passengers`, `PassengerAttachments` e índice único por viagem/assento. Backend e Vite escutam em `127.0.0.1` por padrão. Como não há autenticação, use apenas em desenvolvimento controlado; as fotos contêm dados sensíveis.

Veja [a documentação técnica](docs/etapa-2.md) para rotas, validação e transações.

## Relatórios

Após atualizar o backend, execute `npm run migrate` para adicionar CPF, RG e data de nascimento como campos opcionais no formulário de passageiros.

Em **Viagens → Detalhes da viagem → Relatórios**, escolha um cartão e visualize o PDF. A partir da prévia é possível baixar, abrir para impressão ou exportar em Excel. O mapa do ônibus está disponível em PDF.

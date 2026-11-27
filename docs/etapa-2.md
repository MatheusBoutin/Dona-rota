# Etapa 2 — assentos

## Dados

`Passengers`: viagem, assento, nome, telefone, nome e telefone de emergência, valor pendente em `DECIMAL(12,2)`. Há índice único `(tripId, seatNumber)` e assento positivo. `PassengerAttachments`: passageiro, nome do arquivo, MIME e conteúdo binário. A exclusão física de passageiro elimina anexos por chave estrangeira. Viagens continuam usando exclusão lógica.

## API

- `GET /api/trips/:tripId/passengers`: lista com metadados de fotos, sem conteúdo binário.
- `POST /api/trips/:tripId/seats/:seatNumber/passengers`: cadastro, 201.
- `PATCH|DELETE /api/trips/:tripId/passengers/:passengerId`: edição completa ou remoção.
- `POST /api/trips/:tripId/passengers/:passengerId/move`: corpo `{ "seatNumber": 32 }`; move ou troca.
- `POST /api/trips/:tripId/passengers/:passengerId/attachments`: corpo `{ "filename", "mimeType", "data" }`, com base64.
- `GET|DELETE /api/trips/:tripId/passengers/:passengerId/attachments/:attachmentId`: visualização binária ou exclusão.

Os campos de cadastro são obrigatórios. Telefones aceitam dígitos, espaços, parênteses, hífen e `+`, com 7 a 30 caracteres. O valor deve ser não negativo, até duas casas decimais. Fotos aceitam JPEG, PNG e WebP, têm limite de 5 MB e assinatura de arquivo conferida. Erros seguem o envelope `{error:{code,message}}`.

## Concorrência e capacidade

A criação consulta ocupação e o índice único protege contra cadastros simultâneos. A movimentação usa transação e bloqueio da linha da viagem. Na troca, usa temporariamente o assento `capacidade + 1` e então atualiza os dois passageiros; falha reverte a transação. A redução de capacidade consulta o maior assento ocupado na mesma transação e é rejeitada se ele desapareceria. Operações de criação simultâneas a uma redução dependem do índice e validação no serviço; implantações multiusuário exigirão reforço de isolamento e autenticação.

## Limitações

Ainda não há autenticação nem autorização por usuário. Não exponha a API fora de `127.0.0.1`. As fotos são salvas no banco e a API recebe base64, sem processamento de imagem. Não houve teste integrado com PostgreSQL nesta etapa; execute a migration em um banco de desenvolvimento antes do uso.

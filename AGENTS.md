# Migrations de banco de dados

Sempre que uma alteração exigir mudanças no banco de dados, confirme qual banco o backend de desenvolvimento usa, verifique as migrations pendentes e aplique as necessárias nesse ambiente. Antes de concluir a tarefa, confirme a compatibilidade entre os models do Sequelize e o schema do PostgreSQL e valide os endpoints afetados contra o banco migrado.

import { QueryTypes } from 'sequelize';
import sequelize from '../config/database.js';
import Person from '../models/Person.js';
import { AppError } from './tripService.js';

const fail = (code, message, status = 400, details) => { throw new AppError(status, code, message, details); };
export const contactFields = ['name', 'phone', 'emergencyName', 'emergencyPhone'];
export const documentFields = ['cpf', 'rg', 'birthDate'];
export const digits = value => String(value ?? '').replace(/\D/g, '');
const cpfExpression = "regexp_replace(cpf, '[^0-9]', '', 'g')";
const searchableName = "regexp_replace(translate(lower(name), 'áàâãäéêëíïóôõöúüç', 'aaaaaeeeiioooouuc'), '[[:space:]]+', ' ', 'g')";
export function validatePassenger(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('VALIDATION_ERROR', 'Informe os dados do passageiro.');
  const fields = ['name', 'phone', 'emergencyName', 'emergencyPhone'];
  if (Object.keys(input).some(key => !fields.includes(key) && !['cpf', 'rg', 'birthDate'].includes(key))) fail('VALIDATION_ERROR', 'Há campos desconhecidos.');
  const data = {};
  for (const key of fields.slice(0, 4)) {
    const value = input[key];
    const limit = key.endsWith('Phone') || key === 'phone' ? 30 : 255;
    if (key !== 'name' && (value == null || value === '')) { data[key] = null; continue; }
    if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) fail('VALIDATION_ERROR', `Confira o campo ${key}.`);
    if (limit === 30 && !/^[+\d ()-]{7,30}$/.test(value.trim())) fail('VALIDATION_ERROR', 'Informe um telefone válido.');
    data[key] = value.trim();
  }
  for (const [key, label, pattern] of [
    ['cpf', 'CPF', /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/],
    ['rg', 'RG', /^(?=.{1,30}$)(?=.*\d)[a-z\d. /-]+$/i],
    ['birthDate', 'data de nascimento', /^\d{4}-\d{2}-\d{2}$/],
  ]) {
    if (!Object.hasOwn(input, key)) continue;
    const value = typeof input[key] === 'string' ? input[key].trim() : input[key];
    if (value == null || value === '') { data[key] = null; continue; }
    if (typeof value !== 'string' || !pattern.test(value)) fail('VALIDATION_ERROR', 'Confira o campo ' + label + '.');
    if (key === 'birthDate') {
      const parsed = new Date(value + 'T00:00:00Z');
      if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value || parsed > new Date() || value.startsWith('0000')) {
        fail('VALIDATION_ERROR', 'Informe uma data de nascimento válida.');
      }
    }
    data[key] = value;
  }
  return data;
}

const normalizedName = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
const phoneExpression = "regexp_replace(phone, '[^0-9]', '', 'g')";
const select = 'SELECT id, name, phone FROM "People"';
const capped = ' ORDER BY name, id LIMIT 40';

export async function hasTripIdentity(tripId, person, transaction) {
  const cpf = digits(person.cpf), phone = digits(person.phone);
  if (!cpf && !phone) return false;
  const [match] = await sequelize.query(`
    SELECT 1 FROM "People" WHERE EXISTS (
      SELECT 1 FROM "Passengers" p WHERE p."personId" = "People".id AND p."tripId" = :tripId AND p."deletedAt" IS NULL
    ) AND ((:cpf <> '' AND ${cpfExpression} = :cpf)
      OR (:phone <> '' AND ${phoneExpression} = :phone AND ${searchableName} = :name)) LIMIT 1
  `, { replacements: { tripId, cpf, phone, name: normalizedName(person.name) }, type: QueryTypes.SELECT, transaction });
  return Boolean(match);
}

export async function findPerson(personId, transaction, lock = false) {
  if (!['string', 'number'].includes(typeof personId) || !/^[1-9]\d*$/.test(String(personId)) || Number(personId) > 2147483647) {
    fail('INVALID_ID', 'Identificador inválido.');
  }
  const person = await Person.findByPk(personId, { transaction, ...(lock ? { lock: transaction.LOCK.UPDATE } : {}) });
  if (!person) fail('PERSON_NOT_FOUND', 'Cadastro não encontrado.', 404);
  return person;
}

export const personInclude = attributes => [{ model: Person, as: 'profile', attributes, required: true }];
export function withPerson(passenger) {
  const { profile, ...participation } = passenger.toJSON ? passenger.toJSON() : passenger;
  return { ...participation, ...Object.fromEntries([...(contactFields), ...documentFields]
    .filter(field => profile && Object.hasOwn(profile, field)).map(field => [field, profile[field]])) };
}

async function checkCpf(cpf, excluding, transaction) {
  if (!cpf) return;
  const normalized = digits(cpf);
  await sequelize.query("SELECT pg_advisory_xact_lock(hashtext('dona-rota-cpf'), hashtext(:cpf))", {
    replacements: { cpf: normalized }, transaction,
  });
  const [existing] = await sequelize.query(select + ' WHERE cpf IS NOT NULL AND ' + cpfExpression + ' = :cpf AND id <> :excluding LIMIT 1', {
    replacements: { cpf: normalized, excluding }, type: QueryTypes.SELECT, transaction,
  });
  if (existing) fail('CPF_EXISTS', 'Já existe um cadastro com esse CPF. Use o cadastro existente.', 409, { personId: existing.id });
}

export async function createPerson(values, transaction) {
  await checkCpf(values.cpf, 0, transaction);
  return Person.create(values, { transaction });
}
export async function updatePerson(personId, input, transaction) {
  const values = validatePassenger(input);
  const person = await findPerson(personId, transaction, true);
  if (Object.hasOwn(values, 'cpf') && digits(values.cpf) !== digits(person.cpf)) {
    await checkCpf(values.cpf, person.id, transaction);
  }
  return person.update(values, { transaction });
}

export const personService = {
  async list(query = '') {
    if (typeof query !== 'string' || query.length > 255) fail('VALIDATION_ERROR', 'Pesquisa inválida.');
    const q = normalizedName(query);
    const phone = digits(query);
    return sequelize.query(select + ' WHERE :q = \'\' OR strpos(' + searchableName + ', :q) > 0 OR (:phone <> \'\' AND strpos(' + phoneExpression + ', :phone) > 0)' + capped, {
      replacements: { q, phone }, type: QueryTypes.SELECT,
    });
  },
  async suggestions(input) {
    const { name, phone, cpf } = validatePassenger(input);
    const normalizedCpf = digits(cpf);
    return sequelize.query('SELECT id, name, phone, (cpf IS NOT NULL AND ' + cpfExpression + ' = :cpf) AS "exactCpf" FROM "People" WHERE '
      + '(' + cpfExpression + ' = :cpf AND :cpf <> \'\') OR ' + searchableName + ' = :name OR (' + phoneExpression + ' = :phone AND :phone <> \'\') '
      + 'ORDER BY "exactCpf" DESC, name, id LIMIT 12', {
      replacements: { cpf: normalizedCpf, name: normalizedName(name), phone: digits(phone) }, type: QueryTypes.SELECT,
    });
  },
  async get(personId) {
    const person = await findPerson(personId);
    const history = await sequelize.query(`
      SELECT t.id AS "tripId", t.destination, t."travelDate", p."seatNumber",
        p."deletedAt" IS NOT NULL AS removed, t."deletedAt" IS NOT NULL AS "tripRemoved"
      FROM "Passengers" p JOIN "Trips" t ON t.id = p."tripId"
      WHERE p."personId" = :personId ORDER BY t."travelDate" DESC NULLS LAST, p.id DESC
    `, { replacements: { personId: person.id }, type: QueryTypes.SELECT });
    return { id: person.id, ...person.get(), history };
  },
  async update(personId, input) {
    await sequelize.transaction(transaction => updatePerson(personId, input, transaction));
    return this.get(personId);
  },
};

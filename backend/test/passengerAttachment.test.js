import test from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import Passenger from '../src/models/Passenger.js';
import Attachment from '../src/models/PassengerAttachment.js';
import { passengerService } from '../src/services/passengerService.js';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]).toString('base64');
test('anexo valida tipo, assinatura e tamanho; listagem não inclui conteúdo', async () => {
  const originals = { trip: Trip.findByPk, passenger: Passenger.findOne, create: Attachment.create, list: Attachment.findAll };
  try {
    Trip.findByPk = async () => ({ id: 1 });
    Passenger.findOne = async () => ({ id: 3 });
    Attachment.create = async values => ({ id: 5, ...values });
    Attachment.findAll = async ({ attributes }) => { assert.ok(!attributes.includes('content')); return [{ id: 5, filename: 'doc.jpg' }]; };
    const result = await passengerService.addAttachment(1, 3, { filename: 'doc.jpg', mimeType: 'image/jpeg', data: jpeg });
    assert.equal(result.id, 5);
    assert.equal(result.content, undefined);
    await assert.rejects(passengerService.addAttachment(1, 3, { filename: 'x', mimeType: 'image/png', data: jpeg }), { code: 'INVALID_ATTACHMENT' });
    await assert.rejects(passengerService.addAttachment(1, 3, { filename: 'x', mimeType: 'image/jpeg', data: Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64') }), { code: 'INVALID_ATTACHMENT' });
  } finally { Trip.findByPk = originals.trip; Passenger.findOne = originals.passenger; Attachment.create = originals.create; Attachment.findAll = originals.list; }
});

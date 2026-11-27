import test from 'node:test';
import assert from 'node:assert/strict';
import sequelize from '../src/config/database.js';
import Trip from '../src/models/Trip.js';
import Passenger from '../src/models/Passenger.js';
import Attachment from '../src/models/PassengerAttachment.js';
import { passengerService } from '../src/services/passengerService.js';
const data = { name: 'Ana', phone: '11999999999', emergencyName: 'Maria', emergencyPhone: '11888888888', amountDue: '0' };
function record(id, seatNumber) { return { id, tripId: 1, seatNumber, toJSON() { return { id: this.id, tripId: this.tripId, seatNumber: this.seatNumber }; }, async update(values) { Object.assign(this, values); return this; } }; }
test('assento ocupado é rejeitado; movimento livre e troca mantêm posições', async () => {
  const originals = { transaction: sequelize.transaction, query: sequelize.query, trip: Trip.findByPk, one: Passenger.findOne, max: Passenger.max, create: Passenger.create, attachments: Attachment.findAll };
  const trip = { id: 1, seatCapacity: 32, async reload() {} };
  const first = record(10, 1), second = record(11, 32);
  try {
    sequelize.transaction = async fn => fn({ LOCK: { UPDATE: 'UPDATE' } });
    sequelize.query = async () => [[]];
    Trip.findByPk = async () => trip;
    Passenger.findOne = async ({ where }) => where.id ? [first, second].find(p => p.id === where.id) : [first, second].find(p => p.seatNumber === where.seatNumber);
    Passenger.max = async () => Math.max(first.seatNumber, second.seatNumber);
    Passenger.create = async values => record(12, values.seatNumber);
    Attachment.findAll = async () => [];
    await assert.rejects(passengerService.create(1, 1, data), { code: 'SEAT_OCCUPIED' });
    await passengerService.move(1, 10, 2);
    assert.equal(first.seatNumber, 2);
    await passengerService.move(1, 10, 32);
    assert.equal(first.seatNumber, 32);
    assert.equal(second.seatNumber, 2);
  } finally { sequelize.transaction = originals.transaction; sequelize.query = originals.query; Trip.findByPk = originals.trip; Passenger.findOne = originals.one; Passenger.max = originals.max; Passenger.create = originals.create; Attachment.findAll = originals.attachments; }
});

import { describe, expect, it, vi } from 'vitest';
import { createEventService } from '../../src/services/events.js';

const admin = { id: 'admin', role: 'admin' };
const template = { id: 'template-new', name: 'Transaction salonu', blocks: [{ id: 'A', name: 'A Blok', rows: 2, seatsPerRow: 3 }] };
const input = { title: 'Örnek', startsAt: '2027-02-01T12:00:00Z', bookingMode: 'assigned', templateId: template.id,
  blockPrices: [{ blockId: 'A', priceMinor: 10000 }] };
function fixture(current) {
  const templates = { get: vi.fn(async () => ({ ...template, name: 'Dış salon' })) };
  const repos = { templates: { get: vi.fn(async () => template) },
    events: { get: vi.fn(async () => current), update: vi.fn(async (id, data) => data) },
    reservations: { hasForEvent: vi.fn(async () => false) } };
  const events = { create: vi.fn(async data => data) };
  return { templates, repos, service: createEventService({ templates, events, clock: () => new Date('2027-01-01'), runInTransaction: work => work(repos) }) };
}
describe('Etkinlik yerleşimi okuma sınırı', () => {
  it('update yeni şablonu transaction repository üzerinden okur', async () => {
    const { service, templates, repos } = fixture({ status: 'active', startsAt: input.startsAt, ticketTypes: [] });
    const result = await service.update(admin, 'event', input);
    expect(result.seatingPlan.name).toBe('Transaction salonu');
    expect(repos.templates.get).toHaveBeenCalledWith(template.id);
    expect(templates.get).not.toHaveBeenCalled();
  });
  it('aynı şablonda kaydedilmiş snapshot korunur; iki reader da çağrılmaz', async () => {
    const seatingPlan = { ...template, templateId: template.id, name: 'Kaydedilmiş salon' };
    const { service, templates, repos } = fixture({ status: 'active', startsAt: input.startsAt, seatingPlan, ticketTypes: [] });
    const result = await service.update(admin, 'event', input);
    expect(result.seatingPlan.name).toBe('Kaydedilmiş salon');
    expect(result.seatingPlan.blocks).toEqual(seatingPlan.blocks);
    expect(templates.get).not.toHaveBeenCalled();
    expect(repos.templates.get).not.toHaveBeenCalled();
  });
  it('create dış şablon okuyucusunu kullanmaya devam eder', async () => {
    const { service, templates, repos } = fixture();
    expect((await service.create(admin, input)).seatingPlan.name).toBe('Dış salon');
    expect(templates.get).toHaveBeenCalledWith(template.id);
    expect(repos.templates.get).not.toHaveBeenCalled();
  });
});

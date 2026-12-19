import { ConflictException } from '@nestjs/common';
import type { MealPlan, Prisma } from '@prisma/client';
import type { ContractPriceDoc, TariffStatus } from './operator-tariff-status';

type Cell = { categoryId: string; occupancy: number; price: number; basis?: string };
type Grid = { from: string; slices: { customer?: string | null; guestKind?: string | null; mealPlan: string; cells: Cell[] }[] };
interface Agreement {
  key: string;
  contractId: string;
  number: string;
  account: { code: string; name: string } | null;
  vatRate: number | null;
  from: string;
  until: string | null;
  mealPlan: MealPlan;
  cells: Cell[];
}

function covers(t: Agreement, day: string) {
  return t.from <= day && (!t.until || day <= t.until);
}

export function agreedRate(value: unknown, categoryId: string, occupancy: number, day: string) {
  const t = value as Agreement;
  if (!covers(t, day)) return null;
  const cell = t.cells.find(c => c.categoryId === categoryId && c.occupancy === occupancy);
  return cell ? cell.price / 100 : null;
}

export function channelStatus(value: unknown, docs: ContractPriceDoc[], partnerId: string | null | undefined,
  day = new Date().toISOString().slice(0,10)): TariffStatus {
  const t = value as Agreement;
  const latest = docs.filter(d => d.partnerId === partnerId && d.contractNumber === t.number &&
    d.service === 'ACCOMMODATION' && (d.accountCode ?? null) === (t.account?.code ?? null) &&
    new Date(d.validFrom).toISOString().slice(0,10) <= day && (!d.validTo || new Date(d.validTo).toISOString().slice(0,10) >= day))
    .flatMap(d => ((d.fill ?? []) as Grid[]).map(g => ({ g, vat: d.vatRate })))
    .filter(x => x.g.from <= day).sort((a,b) => b.g.from.localeCompare(a.g.from))[0];
  const cells = latest?.g.slices.find(s => !s.customer && s.guestKind === 'CREW' && s.mealPlan === t.mealPlan)?.cells;
  const valid = covers(t, day) && latest?.vat === t.vatRate && cells?.length && t.cells.length && t.cells.every(c =>
    cells.some(v => v.categoryId === c.categoryId && v.occupancy === c.occupancy && v.price === c.price && v.basis !== 'default-class'));
  return valid ? { state: 'CONFIRMED', applies: true, reason: 'Согласовано по договору' }
    : { state: 'STALE', applies: false, reason: 'Проверьте срок и цены согласованного договора' };
}

export async function installTerms(tx: Prisma.TransactionClient, tenantId: string, partnerId: string, value: unknown) {
  const t = value as Agreement;
  const fail = (): never => { throw new ConflictException('Согласуйте действующие цены и категории с Kars Avia'); };
  if (!t?.key || !t.number || !t.contractId || !Array.isArray(t.cells) || !t.cells.length ||
      !['NONE','BB','HB','FB'].includes(t.mealPlan)) return fail();
  const rooms = await tx.room.findMany({ where: { tenantId, isActive: true, archivedAt: null,
    roomType: { isActive: true, archivedAt: null } }, select: { roomTypeId: true, roomType: { select: { maxOccupancy: true } } } });
  if (!rooms.length || rooms.some(r => !t.cells.some(c => c.categoryId === r.roomTypeId)) ||
      t.cells.some(c => !Number.isSafeInteger(c.price) || c.price <= 0 || !Number.isInteger(c.occupancy) ||
        c.occupancy < 1 || !rooms.some(r => r.roomTypeId === c.categoryId && r.roomType.maxOccupancy >= c.occupancy))) return fail();
  const docs = await tx.partnerContractPrice.findMany({ where: { tenantId, partnerId, contractNumber: t.number } });
  if (!channelStatus(t, docs.map(d => ({ ...d, vatRate: d.vatRate == null ? null : Number(d.vatRate) })), partnerId).applies) return fail();
  const account = t.account ? await tx.partnerAccount.findUnique({
    where: { partnerId_code: { partnerId, code: t.account.code } },
  }) : null;
  if (t.account && !account?.isActive) return fail();
  await tx.ratePlan.create({ data: {
    tenantId, partnerId, partnerAccountId: account?.id, forOperator: true, guestKind: 'CREW',
    code: 'KARS-' + t.key.slice(0, 10), name: 'Kars Avia · ' + t.number, operatorContract: t.number,
    channelTerms: value as Prisma.InputJsonValue, mealPlan: t.mealPlan, vatRate: t.vatRate, occupancyPricing: true,
    standardRates: { create: t.cells.map(c => ({ tenantId, roomTypeId: c.categoryId, occupancy: c.occupancy, price: c.price / 100 })) },
  } });
}

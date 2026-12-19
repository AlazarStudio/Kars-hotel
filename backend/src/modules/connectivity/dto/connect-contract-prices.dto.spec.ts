import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ConnectFillDto } from './connect-contract-prices.dto';

function grid(extra: Record<string, unknown>) {
  const cell = { categoryId: 'aa5b04a7-e055-49d5-8362-8da832815afe', occupancy: 1, price: 350000, ...extra };
  return plainToInstance(ConnectFillDto, {
    from: '2026-12-19',
    slices: [{ customer: null, guestKind: 'CREW', mealPlan: 'NONE', cells: [cell] }],
  });
}

const strict = { whitelist: true, forbidNonWhitelisted: true };

it.each(['category', 'class', 'kind', 'default-class', undefined])('accepts Avia price basis %s', (basis) => {
  const dto = grid(basis === undefined ? {} : { basis });
  expect(validateSync(dto, strict)).toHaveLength(0);
  expect(dto.slices[0].cells[0]).toMatchObject({ price: 350000, ...(basis ? { basis } : {}) });
});

it.each([{ basis: 'other' }, { unrelated: 'category' }])('rejects invalid cell fields %j', (extra) => {
  expect(validateSync(grid(extra), strict)).toHaveLength(1);
});

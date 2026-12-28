import { validateChannelGuests } from './channel-guest.dto';

const baby = { fullName: 'Baby', category: 'INFANT', occupiesPlace: false, adultIndex: 0 } as const;
const adult = { fullName: 'Adult', category: 'ADULT', occupiesPlace: true } as const;
const unlinked = { fullName: 'Baby', category: 'INFANT', occupiesPlace: false } as const;

it('allows an unlinked infant without a place only on a disruption booking', () => {
  expect(() => validateChannelGuests([adult, unlinked], 'DISRUPTION')).not.toThrow();
  expect(() => validateChannelGuests([adult, unlinked], 'CREW')).toThrow();
  expect(() => validateChannelGuests([adult, unlinked])).toThrow();
  expect(() => validateChannelGuests([adult, { ...baby, adultIndex: 1 }], 'DISRUPTION')).toThrow();
  expect(() => validateChannelGuests([adult, { ...unlinked, category: 'CHILD' }], 'DISRUPTION')).toThrow();
});

it('links only to an adult in this booking and never exempts a child from occupancy', () => {
  expect(() => validateChannelGuests([adult, baby])).not.toThrow();
  expect(() => validateChannelGuests([baby])).toThrow();
  expect(() => validateChannelGuests([adult, { ...baby, adultIndex: 2 }])).toThrow();
  expect(() => validateChannelGuests([adult, { ...baby, category: 'CHILD' }])).toThrow();
});

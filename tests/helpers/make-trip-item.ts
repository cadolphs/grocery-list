// Shared TripItem fixture for every test that needs a full TripItem (#98).
// Pass only the fields the test is about; a new required TripItem field gets
// its default here and nowhere else. Test support only: never import this from
// production source.

import { TripItem } from '../../src/domain/types';

export const makeTripItem = (overrides: Partial<TripItem> = {}): TripItem => ({
  id: 'trip-item-1',
  name: 'Milk',
  houseArea: 'Fridge',
  storeLocation: { section: 'Dairy', aisleNumber: 3 },
  itemType: 'staple',
  stapleId: null,
  source: 'preloaded',
  decision: 'needed',
  inCart: false,
  inCartAt: null,
  ...overrides,
});

/**
 * Regression test for #129: a one-off on the trip can be edited from the
 * store view, so a wrong section or aisle can be fixed mid-trip.
 *
 * A one-off added through the add sheet is stored twice: a library one-off
 * (empty house area) and a trip item under a placeholder area with no
 * stapleId link. Both get the corrected store location.
 */

import React from 'react';
import {
  render,
  fireEvent,
  screen,
  within,
} from '@testing-library/react-native';
import { ServiceProvider } from '../../src/ui/ServiceProvider';
import { StoreView } from '../../src/ui/StoreView';
import { createStapleLibrary } from '../../src/domain/staple-library';
import { createNullLibraryStorage } from '../../src/adapters/null/null-library-storage';
import { createNullTripStorage } from '../../src/adapters/null/null-trip-storage';
import { createTrip } from '../../src/domain/trip';
import { TripItemRow } from '../../src/ui/TripItemRow';

const WRONG_LOCATION = { section: 'Produce', aisleNumber: 1 };

const createServices = ({ inLibrary }: { readonly inLibrary: boolean }) => {
  const stapleLibrary = createStapleLibrary(createNullLibraryStorage([]));
  const tripService = createTrip(createNullTripStorage());
  tripService.initializeFromStorage([]);
  if (inLibrary) {
    stapleLibrary.addOneOff({ name: 'Candles', storeLocation: WRONG_LOCATION });
  }
  // Same shape as the add sheet's one-off submit: placeholder area, no stapleId.
  tripService.addItem({
    name: 'Candles',
    houseArea: 'Kitchen Cabinets',
    storeLocation: WRONG_LOCATION,
    itemType: 'one-off',
    source: 'quick-add',
  });
  return { stapleLibrary, tripService };
};

const renderStore = (services: ReturnType<typeof createServices>) =>
  render(
    <ServiceProvider
      stapleLibrary={services.stapleLibrary}
      tripService={services.tripService}
    >
      <StoreView />
    </ServiceProvider>,
  );

const moveCandlesToParty = (): void => {
  fireEvent(screen.getByText('Candles'), 'longPress');
  expect(screen.getByText("Edit 'Candles'")).toBeTruthy();
  fireEvent.changeText(
    screen.getByPlaceholderText('Store section...'),
    'Party',
  );
  fireEvent.changeText(screen.getByPlaceholderText('Aisle number'), '9');
  fireEvent.press(screen.getByText('Save Changes'));
};

describe('store view: editing a one-off (#129)', () => {
  it('long-press opens the edit sheet with only the store location', () => {
    renderStore(createServices({ inLibrary: true }));

    fireEvent(screen.getByText('Candles'), 'longPress');

    expect(screen.getByText("Edit 'Candles'")).toBeTruthy();
    expect(screen.getByPlaceholderText('Store section...').props.value).toBe(
      'Produce',
    );
    // A one-off has no house area to pick and is not a staple to delete.
    expect(screen.queryByTestId(/^area-button-/)).toBeNull();
    expect(screen.queryByText('Delete Staple')).toBeNull();
  });

  it('saving moves the trip row and fixes the library one-off', () => {
    const services = createServices({ inLibrary: true });
    renderStore(services);

    moveCandlesToParty();

    expect(screen.queryByText("Edit 'Candles'")).toBeNull();
    expect(screen.queryByTestId('aisle-section-Produce')).toBeNull();
    expect(
      within(screen.getByTestId('aisle-section-Party')).getByText('Candles'),
    ).toBeTruthy();
    const libraryOneOff = services.stapleLibrary
      .listAll()
      .find((item) => item.name === 'Candles');
    expect(libraryOneOff?.storeLocation).toEqual({
      section: 'Party',
      aisleNumber: 9,
    });
  });

  it('a one-off on the trip but not in the library can still be moved', () => {
    const services = createServices({ inLibrary: false });
    renderStore(services);

    moveCandlesToParty();

    expect(
      within(screen.getByTestId('aisle-section-Party')).getByText('Candles'),
    ).toBeTruthy();
    expect(services.stapleLibrary.listAll()).toEqual([]);
  });

  // Same fallback as the add sheet: a blank section files the item under
  // Uncategorized rather than a nameless heading.
  it('saving a blank section files the one-off under Uncategorized', () => {
    const services = createServices({ inLibrary: true });
    renderStore(services);

    fireEvent(screen.getByText('Candles'), 'longPress');
    fireEvent.changeText(screen.getByPlaceholderText('Store section...'), '');
    fireEvent.press(screen.getByText('Save Changes'));

    expect(
      within(screen.getByTestId('aisle-section-Uncategorized')).getByText(
        'Candles',
      ),
    ).toBeTruthy();
    const libraryOneOff = services.stapleLibrary
      .listAll()
      .find((item) => item.name === 'Candles');
    expect(libraryOneOff?.storeLocation.section).toBe('Uncategorized');
  });

  // pr-review: an add-sheet one-off always gets the placeholder area, so it
  // can share name and area with a real staple. Each row edits its own item.
  it('a staple sharing name and area with a one-off still opens the staple editor', () => {
    const services = createServices({ inLibrary: true });
    services.stapleLibrary.addStaple({
      name: 'Candles',
      houseArea: 'Kitchen Cabinets',
      storeLocation: { section: 'Bakery', aisleNumber: null },
    });
    services.tripService.addItem({
      name: 'Candles',
      houseArea: 'Kitchen Cabinets',
      storeLocation: { section: 'Bakery', aisleNumber: null },
      itemType: 'staple',
      source: 'quick-add',
    });
    renderStore(services);

    fireEvent(
      within(screen.getByTestId('aisle-section-Bakery')).getByText('Candles'),
      'longPress',
    );

    expect(
      screen.getByTestId('area-button-Kitchen Cabinets-active'),
    ).toBeTruthy();
    expect(screen.getByPlaceholderText('Store section...').props.value).toBe(
      'Bakery',
    );
  });
});

// Home keeps today's behavior: a one-off sits under a placeholder house area
// there, so it is edited from the store view only.
describe('home view: a one-off is not editable (#129)', () => {
  it('long-press on a one-off row on Home does nothing', () => {
    const onLongPress = jest.fn();
    render(
      <TripItemRow
        item={{
          id: 'item-1',
          name: 'Candles',
          houseArea: 'Kitchen Cabinets',
          storeLocation: WRONG_LOCATION,
          itemType: 'one-off',
          stapleId: null,
          source: 'quick-add',
          decision: 'needed',
          inCart: false,
          inCartAt: null,
        }}
        mode="home"
        onLongPress={onLongPress}
      />,
    );

    fireEvent(screen.getByText('Candles'), 'longPress');

    expect(onLongPress).not.toHaveBeenCalled();
  });
});

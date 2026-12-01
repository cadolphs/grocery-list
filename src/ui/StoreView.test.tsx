// StoreView render-path tests
// Behavioral acceptance: section ordering at the call site (testID render
// order, no spies on domain helpers) and how an item in cart reads (#128).

import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { StoreView } from './StoreView';
import { theme } from './theme';
import { ServiceProvider } from './ServiceProvider';
import { createStapleLibrary } from '../domain/staple-library';
import { createTrip } from '../domain/trip';
import { createNullLibraryStorage } from '../adapters/null/null-library-storage';
import { createNullTripStorage } from '../adapters/null/null-trip-storage';
import { createNullSectionOrderStorage } from '../adapters/null/null-section-order-storage';
import { SectionOrderStorage } from '../ports/section-order-storage';
import { StapleInput } from '../domain/trip';

// Trip operations take a trip item id; these tests name the item instead.
const itemIdNamed = (
  trip: { getItems: () => ReadonlyArray<{ id: string; name: string }> },
  name: string,
): string =>
  trip.getItems().find((item) => item.name === name)?.id ?? `missing-${name}`;

const makeStaple = (
  name: string,
  section: string,
  aisleNumber: number | null,
): StapleInput => ({
  name,
  houseArea: 'Kitchen Cabinets',
  storeLocation: { section, aisleNumber },
});

type Harness = {
  readonly element: React.JSX.Element;
};

const renderStoreViewWithGroups = (
  staples: readonly StapleInput[],
  sectionOrderStorage: SectionOrderStorage,
): Harness => {
  const libraryStorage = createNullLibraryStorage([]);
  const stapleLibrary = createStapleLibrary(libraryStorage);
  const tripStorage = createNullTripStorage();
  const tripService = createTrip(tripStorage);
  // Seed the trip with items so groupBySection has groups to render
  tripService.initializeFromStorage(staples);
  // #96: staples start Undecided; the store lists only Needed ones.
  staples.forEach((s) =>
    tripService.setDecision(itemIdNamed(tripService, s.name), 'needed'),
  );

  const element = (
    <ServiceProvider
      stapleLibrary={stapleLibrary}
      tripService={tripService}
      sectionOrderStorage={sectionOrderStorage}
    >
      <StoreView />
    </ServiceProvider>
  );
  return { element };
};

const aisleSectionTestIds = (root: ReturnType<typeof render>): string[] =>
  root
    .getAllByTestId(/^aisle-section-/)
    .map((node) => String(node.props.testID));

describe('StoreView section ordering at the call site', () => {
  test('appends newly-discovered sections after the user-defined order', () => {
    // GIVEN groups that include a newly-introduced section absent from the persisted order
    const sectionOrderStorage = createNullSectionOrderStorage([
      'Produce',
      'Bakery',
    ]);
    const { element } = renderStoreViewWithGroups(
      [
        makeStaple('Bread', 'Bakery', 1),
        makeStaple('Apple', 'Produce', 3),
        makeStaple('Mystery', 'NewAisle', 9),
      ],
      sectionOrderStorage,
    );

    // WHEN StoreView mounts
    const tree = render(element);

    // THEN AisleSection testIDs render with the user-ordered sections first
    // and the newly-discovered section appended afterwards
    expect(aisleSectionTestIds(tree)).toEqual([
      'aisle-section-Produce',
      'aisle-section-Bakery',
      'aisle-section-NewAisle',
    ]);
  });

  test('preserves default grouping when sectionOrder is null (no customization)', () => {
    // GIVEN no custom order persisted
    const sectionOrderStorage = createNullSectionOrderStorage(null);
    const { element } = renderStoreViewWithGroups(
      [makeStaple('Bread', 'Bakery', 1), makeStaple('Apple', 'Produce', 3)],
      sectionOrderStorage,
    );

    // WHEN StoreView mounts
    const tree = render(element);

    // THEN existing aisle-number ordering is preserved
    expect(aisleSectionTestIds(tree)).toEqual([
      'aisle-section-Bakery',
      'aisle-section-Produce',
    ]);
  });
});

// #128: an item in cart must be obvious at arm's length, without relying on the
// strikethrough (which does not always render on native).
describe('StoreView items in cart', () => {
  const nameStyle = (
    node: ReturnType<ReturnType<typeof render>['getByText']>,
  ) => StyleSheet.flatten(node.props.style);

  test('tapping an item puts it in cart: box ticked, name struck through in grey', () => {
    // GIVEN a store list with two needed items
    const { element } = renderStoreViewWithGroups(
      [makeStaple('Bread', 'Bakery', 1), makeStaple('Apple', 'Produce', 3)],
      createNullSectionOrderStorage([]),
    );
    const screen = render(element);
    expect(
      screen.getByRole('checkbox', { name: 'Bread', checked: false }),
    ).toBeTruthy();

    // WHEN the shopper taps Bread
    fireEvent.press(screen.getByText('Bread'));

    // THEN Bread reads as a ticked checkbox, its name done; Apple is untouched
    expect(
      screen.getByRole('checkbox', { name: 'Bread', checked: true }),
    ).toBeTruthy();
    expect(screen.getByTestId('checked-Bread')).toBeTruthy();
    // The box and its tick are the cue that survives a missing strikethrough.
    expect(
      within(screen.getByTestId('checkbox-Bread')).getByText('\u2713'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('checkbox-Apple')).queryByText('\u2713'),
    ).toBeNull();
    expect(nameStyle(screen.getByText('Bread'))).toMatchObject({
      color: theme.color.textDone,
      textDecorationLine: 'line-through',
    });
    expect(
      screen.getByRole('checkbox', { name: 'Apple', checked: false }),
    ).toBeTruthy();
    expect(nameStyle(screen.getByText('Apple')).color).toBe(theme.color.text);
  });
});

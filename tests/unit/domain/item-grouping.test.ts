// Unit tests for item grouping pure functions

import {
  groupByArea,
  groupBySection,
  SectionGroup,
} from '../../../src/domain/item-grouping';
import { TripItem, HouseArea } from '../../../src/domain/types';
import { makeTripItem } from '../../helpers/make-trip-item';

// This file's items: id follows the name, and the section defaults to General.
const groupingItem = (
  overrides: Partial<TripItem> & { name: string; houseArea: HouseArea },
): TripItem =>
  makeTripItem({
    storeLocation: { section: 'General', aisleNumber: null },
    ...overrides,
    id: `trip-item-${overrides.name}`,
  });

const ALL_HOUSE_AREAS: HouseArea[] = [
  'Bathroom',
  'Garage Pantry',
  'Kitchen Cabinets',
  'Fridge',
  'Freezer',
];

describe('groupByArea', () => {
  it('returns all 5 house areas even when given empty items', () => {
    const result = groupByArea([], ALL_HOUSE_AREAS);

    expect(result).toHaveLength(5);
    const areas = result.map((g) => g.area);
    expect(areas).toEqual(expect.arrayContaining(ALL_HOUSE_AREAS));
  });

  it('groups items under their correct house area', () => {
    const items = [
      groupingItem({ name: 'Whole milk', houseArea: 'Fridge' }),
      groupingItem({ name: 'Butter', houseArea: 'Fridge' }),
      groupingItem({ name: 'Shampoo', houseArea: 'Bathroom' }),
    ];

    const result = groupByArea(items, ALL_HOUSE_AREAS);

    const fridgeGroup = result.find((g) => g.area === 'Fridge')!;
    expect(fridgeGroup.items).toHaveLength(2);
    expect(fridgeGroup.items.map((i) => i.name)).toEqual(
      expect.arrayContaining(['Whole milk', 'Butter']),
    );

    const bathroomGroup = result.find((g) => g.area === 'Bathroom')!;
    expect(bathroomGroup.items).toHaveLength(1);
    expect(bathroomGroup.items[0]!.name).toBe('Shampoo');
  });

  it('computes totalCount as number of items in each area', () => {
    const items = [
      groupingItem({ name: 'Whole milk', houseArea: 'Fridge' }),
      groupingItem({ name: 'Butter', houseArea: 'Fridge' }),
      groupingItem({ name: 'Ice cream', houseArea: 'Freezer' }),
    ];

    const result = groupByArea(items, ALL_HOUSE_AREAS);

    expect(result.find((g) => g.area === 'Fridge')!.totalCount).toBe(2);
    expect(result.find((g) => g.area === 'Freezer')!.totalCount).toBe(1);
    expect(result.find((g) => g.area === 'Bathroom')!.totalCount).toBe(0);
  });

  it('computes neededCount as the number of Needed items', () => {
    const items = [
      groupingItem({
        name: 'Whole milk',
        houseArea: 'Fridge',
        decision: 'needed',
      }),
      groupingItem({
        name: 'Butter',
        houseArea: 'Fridge',
        decision: 'not-needed',
      }),
      groupingItem({ name: 'Yogurt', houseArea: 'Fridge', decision: 'needed' }),
    ];

    const result = groupByArea(items, ALL_HOUSE_AREAS);

    const fridgeGroup = result.find((g) => g.area === 'Fridge')!;
    expect(fridgeGroup.neededCount).toBe(2);
    expect(fridgeGroup.totalCount).toBe(3);
  });
});

describe('groupBySection', () => {
  it('returns empty array for empty items', () => {
    const result = groupBySection([]);

    expect(result).toEqual([]);
  });

  it('groups items by section name regardless of aisle number', () => {
    const items = [
      groupingItem({
        name: 'Bread',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 4 },
      }),
      groupingItem({
        name: 'Pasta',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 5 },
      }),
      groupingItem({
        name: 'Soap',
        houseArea: 'Bathroom',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 7 },
      }),
      groupingItem({
        name: 'Apple',
        houseArea: 'Kitchen Cabinets',
        storeLocation: { section: 'Produce', aisleNumber: null },
      }),
    ];

    const result: SectionGroup[] = groupBySection(items);

    expect(result).toHaveLength(2);
    const sections = result.map((g) => g.section);
    expect(sections).toEqual(
      expect.arrayContaining(['Inner Aisles', 'Produce']),
    );

    const innerAisles = result.find((g) => g.section === 'Inner Aisles')!;
    expect(innerAisles.items).toHaveLength(3);
    expect(innerAisles.totalCount).toBe(3);

    const produce = result.find((g) => g.section === 'Produce')!;
    expect(produce.items).toHaveLength(1);
  });

  it('orders items within a section by aisleNumber ascending', () => {
    const items = [
      groupingItem({
        name: 'Soap',
        houseArea: 'Bathroom',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 7 },
      }),
      groupingItem({
        name: 'Bread',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 4 },
      }),
      groupingItem({
        name: 'Pasta',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 5 },
      }),
    ];

    const result = groupBySection(items);

    expect(result).toHaveLength(1);
    expect(result[0]!.items.map((i) => i.name)).toEqual([
      'Bread',
      'Pasta',
      'Soap',
    ]);
  });

  it('orders items with null aisleNumber after numbered aisles within the same section', () => {
    const items = [
      groupingItem({
        name: 'Bulk Bin Oats',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: null },
      }),
      groupingItem({
        name: 'Pasta',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 5 },
      }),
      groupingItem({
        name: 'Bread',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 4 },
      }),
    ];

    const result = groupBySection(items);

    expect(result[0]!.items.map((i) => i.name)).toEqual([
      'Bread',
      'Pasta',
      'Bulk Bin Oats',
    ]);
  });

  it('preserves input order as a stable secondary order for items with the same aisleNumber', () => {
    const items = [
      groupingItem({
        name: 'Pasta',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 5 },
      }),
      groupingItem({
        name: 'Rice',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 5 },
      }),
      groupingItem({
        name: 'Beans',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 5 },
      }),
    ];

    const result = groupBySection(items);

    expect(result[0]!.items.map((i) => i.name)).toEqual([
      'Pasta',
      'Rice',
      'Beans',
    ]);
  });

  it('preserves every input item in the resulting groups (no silent loss)', () => {
    // Contract: every item passed to groupBySection MUST appear in exactly one
    // resulting group's items array. This guards against the comparator's
    // fallback masking wiring bugs (D2).
    const items = [
      groupingItem({
        name: 'Bread',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 4 },
      }),
      groupingItem({
        name: 'Pasta',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 5 },
      }),
      groupingItem({
        name: 'Apple',
        houseArea: 'Kitchen Cabinets',
        storeLocation: { section: 'Produce', aisleNumber: null },
      }),
      groupingItem({
        name: 'Bulk Bin Oats',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: null },
      }),
    ];

    const result = groupBySection(items);

    const allGroupedIds = result.flatMap((g) => g.items.map((i) => i.id));
    const inputIds = items.map((i) => i.id);
    expect(allGroupedIds).toHaveLength(inputIds.length);
    expect(allGroupedIds).toEqual(expect.arrayContaining(inputIds));
  });

  it('computes totalCount and inCartCount per section', () => {
    const items = [
      groupingItem({
        name: 'Bread',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 4 },
        inCart: true,
      }),
      groupingItem({
        name: 'Pasta',
        houseArea: 'Garage Pantry',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 5 },
        inCart: false,
      }),
      groupingItem({
        name: 'Soap',
        houseArea: 'Bathroom',
        storeLocation: { section: 'Inner Aisles', aisleNumber: 7 },
        inCart: true,
      }),
    ];

    const result = groupBySection(items);

    expect(result[0]!.totalCount).toBe(3);
    expect(result[0]!.inCartCount).toBe(2);
  });
});

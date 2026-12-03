// Regression: completed area shows Undo button that calls onUndoArea
// Feature: allow users to uncomplete a sweep area from the UI

import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { AreaSection } from '../../src/ui/AreaSection';
import { AreaGroup } from '../../src/domain/item-grouping';
import { TripItem } from '../../src/domain/types';
import { makeTripItem } from '../helpers/make-trip-item';

const createTestItem = (overrides: Partial<TripItem> = {}): TripItem =>
  makeTripItem({ id: 'item-1', stapleId: 'staple-1', ...overrides });

const createTestAreaGroup = (): AreaGroup => ({
  area: 'Fridge',
  items: [createTestItem()],
  totalCount: 1,
  neededCount: 1,
});

describe('completed area shows undo button', () => {
  it('shows Undo affordance when area is completed', () => {
    const onUndoArea = jest.fn();

    render(
      <AreaSection
        areaGroup={createTestAreaGroup()}
        undecidedCount={0}
        onUndoArea={onUndoArea}
      />,
    );

    expect(screen.getByText('Undo')).toBeTruthy();
  });

  it('calls onUndoArea with area name when Undo is tapped', () => {
    const onUndoArea = jest.fn();

    render(
      <AreaSection
        areaGroup={createTestAreaGroup()}
        undecidedCount={0}
        onUndoArea={onUndoArea}
      />,
    );

    fireEvent.press(screen.getByText('Undo'));

    expect(onUndoArea).toHaveBeenCalledWith('Fridge');
    expect(onUndoArea).toHaveBeenCalledTimes(1);
  });

  it('does not show Undo when area is not completed', () => {
    const onUndoArea = jest.fn();

    render(
      <AreaSection
        areaGroup={createTestAreaGroup()}
        undecidedCount={1}
        onUndoArea={onUndoArea}
      />,
    );

    expect(screen.queryByText('Undo')).toBeNull();
  });
});

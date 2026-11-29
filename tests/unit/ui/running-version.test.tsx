/**
 * The settings menu shows which commit the app is running (ADR-018).
 */

import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { ServiceProvider } from '../../../src/ui/ServiceProvider';
import { AppShell } from '../../../src/ui/AppShell';
import { createStapleLibrary } from '../../../src/domain/staple-library';
import { createNullLibraryStorage } from '../../../src/adapters/null/null-library-storage';
import { createNullTripStorage } from '../../../src/adapters/null/null-trip-storage';
import { createNullAreaStorage } from '../../../src/adapters/null/null-area-storage';
import { createTrip } from '../../../src/domain/trip';
import { createAreaManagement } from '../../../src/domain/area-management';

const renderShell = (runningVersion?: string) => {
  const libraryStorage = createNullLibraryStorage([]);
  const tripStorage = createNullTripStorage();
  const areaStorage = createNullAreaStorage(['Kitchen']);
  return render(
    <ServiceProvider
      stapleLibrary={createStapleLibrary(libraryStorage)}
      tripService={createTrip(tripStorage)}
      areaManagement={createAreaManagement(
        areaStorage,
        libraryStorage,
        tripStorage,
      )}
    >
      <AppShell runningVersion={runningVersion} />
    </ServiceProvider>,
  );
};

describe('running version in the settings menu', () => {
  test('the settings menu shows the running version', () => {
    renderShell('3e8d470');

    fireEvent.press(screen.getByTestId('settings-button'));

    expect(screen.getByTestId('running-version')).toHaveTextContent(
      'Version 3e8d470',
    );
  });

  test('the version stays out of the main view', () => {
    renderShell('3e8d470');

    expect(screen.queryByTestId('running-version')).toBeNull();
  });

  test('without a running version the settings menu shows no version line', () => {
    renderShell();

    fireEvent.press(screen.getByTestId('settings-button'));

    expect(screen.queryByTestId('running-version')).toBeNull();
  });
});

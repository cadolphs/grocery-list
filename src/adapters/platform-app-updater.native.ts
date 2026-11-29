// Platform app updater (iOS / Android) - the expo-updates adapter (ADR-018).
// Web resolves platform-app-updater.ts, which owns the exported type.

import { createExpoUpdatesAppUpdater } from './expo-updates/expo-updates-app-updater';
import type { CreatePlatformAppUpdater } from './platform-app-updater';

export const createPlatformAppUpdater: CreatePlatformAppUpdater =
  createExpoUpdatesAppUpdater;

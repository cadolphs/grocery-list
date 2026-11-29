// Platform app updater (web) - the null adapter: the web app is deployed by
// Firebase Hosting, not by over-the-air updates (ADR-018). iOS and Android
// resolve platform-app-updater.native.ts. Jest also resolves the `.native`
// twin, so jest.setup.js maps it back to this file.

import { runningVersionLabel } from '../domain/running-version';
import { AppUpdater } from '../ports/app-updater';
import { createNullAppUpdater } from './null/null-app-updater';

export type CreatePlatformAppUpdater = (
  commitSha: string | undefined,
) => AppUpdater;

export const createPlatformAppUpdater: CreatePlatformAppUpdater = (commitSha) =>
  createNullAppUpdater(runningVersionLabel(commitSha, 'dev'));

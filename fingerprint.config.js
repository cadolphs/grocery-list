// Inputs of the fingerprint that is the app's runtime version (ADR-018).
// An over-the-air update only reaches a build with the same fingerprint, so
// everything hashed here forces a new `phone` build when it changes.
//
// `sourceSkips` replaces the preset's list, so the first six repeat the
// default `balanced` preset. The last two are ours: npm scripts and
// .gitignore change often and never change native code.
//
// Editing this file changes the fingerprint. Check a change with
//   npx expo-updates fingerprint:generate --platform android
/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  sourceSkips: [
    'PackageJsonAndroidAndIosScriptsIfNotContainRun',
    'ExpoConfigVersions',
    'ExpoConfigRuntimeVersionIfString',
    'EasJson',
    'Easignore',
    'AutolinkingConfigPaths',
    'PackageJsonScriptsAll',
    'GitIgnore',
  ],
};

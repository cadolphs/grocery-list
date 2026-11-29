import { useMemo } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAppInitialization } from './src/hooks/useAppInitialization';
import { useAuth } from './src/hooks/useAuth';
import { useAppUpdater } from './src/hooks/useAppUpdater';
import { useIsWeb } from './src/hooks/useIsWeb';
import { createPlatformAppUpdater } from './src/adapters/platform-app-updater';
import { createAuthService } from './src/auth/AuthService';
import { ServiceProvider } from './src/ui/ServiceProvider';
import { AppShell } from './src/ui/AppShell';
import { ErrorBoundary } from './src/ui/ErrorBoundary';
import { GestureRoot } from './src/ui/GestureRoot';
import { LoadingScreen } from './src/ui/LoadingScreen';
import { LoginScreen } from './src/ui/LoginScreen';
import { theme } from './src/ui/theme';

export default function App() {
  const authService = useMemo(() => createAuthService(), []);
  const { user, loading, signIn, signUp, signOut } = useAuth(authService);

  // Over-the-air updates (ADR-018). The stamp is inlined when the bundle is
  // made; it must be read with this exact expression for that to happen.
  const appUpdater = useMemo(
    () => createPlatformAppUpdater(process.env.EXPO_PUBLIC_GIT_SHA),
    [],
  );
  const { runningVersion } = useAppUpdater(appUpdater);
  const isWeb = useIsWeb();

  const { isReady, services } = useAppInitialization(user ? user : undefined);

  if (loading) {
    return (
      <SafeAreaProvider>
        <LoadingScreen />
      </SafeAreaProvider>
    );
  }

  if (!user) {
    return (
      <SafeAreaProvider>
        <LoginScreen signIn={signIn} signUp={signUp} />
      </SafeAreaProvider>
    );
  }

  if (!isReady || services === null) {
    return (
      <SafeAreaProvider>
        <LoadingScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <GestureRoot style={styles.container}>
        <ServiceProvider
          stapleLibrary={services.stapleLibrary}
          tripService={services.tripService}
          areaManagement={services.areaManagement}
          sectionOrderStorage={services.sectionOrderStorage}
        >
          <ErrorBoundary>
            <AppShell
              signOut={signOut}
              runningVersion={isWeb ? undefined : runningVersion}
            />
          </ErrorBoundary>
        </ServiceProvider>
        <StatusBar style="auto" />
      </GestureRoot>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.color.ground,
  },
});

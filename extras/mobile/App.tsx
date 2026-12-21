import { useFonts } from 'expo-font';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { core } from './src/app/core';
import { CoreContext } from './src/app/hooks';
import { AppNavigation } from './src/app/navigation';
import { startNotifications } from './src/app/notifications';
import { colors, fontFamilies } from './src/ui/theme';

export default function App() {
  const [fontsLoaded] = useFonts({
    [fontFamilies.regular]: require('./assets/fonts/Geist-Regular.ttf'),
    [fontFamilies.medium]: require('./assets/fonts/Geist-Medium.ttf'),
    [fontFamilies.semiBold]: require('./assets/fonts/Geist-SemiBold.ttf'),
    [fontFamilies.mono]: require('./assets/fonts/GeistMono-Regular.ttf'),
    [fontFamilies.monoMedium]: require('./assets/fonts/GeistMono-Medium.ttf'),
  });

  useEffect(() => startNotifications(core), []);

  if (!fontsLoaded) {
    return <View style={styles.loading} />;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <CoreContext.Provider value={core}>
        <SafeAreaProvider>
          <StatusBar style="light" />
          <AppNavigation />
        </SafeAreaProvider>
      </CoreContext.Provider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loading: {
    flex: 1,
    backgroundColor: colors.background,
  },
});

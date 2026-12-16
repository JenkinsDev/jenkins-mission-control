import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet } from 'react-native';

import { TestScreen } from '../../app/TestScreen';
import { BackBar, Icon, Panel, Row, Screen, colors } from '../../ui';
import { Gallery } from '../../ui/Gallery';

type DeveloperView = 'menu' | 'test' | 'gallery';

export interface DeveloperProps {
  onBack(): void;
}

export function Developer({ onBack }: DeveloperProps) {
  const [view, setView] = useState<DeveloperView>('menu');

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (view === 'menu') onBack();
      else setView('menu');
      return true;
    });
    return () => subscription.remove();
  }, [view, onBack]);

  if (view === 'test') {
    return (
      <TestScreen onBack={() => setView('menu')} onOpenGallery={() => setView('gallery')} />
    );
  }

  if (view === 'gallery') {
    return <Gallery onBack={() => setView('menu')} />;
  }

  return (
    <Screen>
      <BackBar title="Developer" onBack={onBack} actions={null} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Panel>
          <Row
            title="Test screen"
            description="Native terminal and message box checks"
            leading={<Icon name="term" color={colors.muted} />}
            trailing={<Icon name="ch" color={colors.dim} />}
            divider={false}
            onPress={() => setView('test')}
          />
          <Row
            title="UI Gallery"
            description="Shared pieces with made-up content"
            leading={<Icon name="eye" color={colors.muted} />}
            trailing={<Icon name="ch" color={colors.dim} />}
            onPress={() => setView('gallery')}
          />
        </Panel>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 24,
  },
});

import { useEffect, useState } from 'react';
import { BackHandler, ScrollView } from 'react-native';

import { TestScreen } from '../../app/TestScreen';
import { Icon, Screen, rd, usePageInsets } from '../../ui';
import { Card, CardRow, PageHeader, pageStyles } from '../pairing/parts';
import { Gallery } from '../../ui/Gallery';

type DeveloperView = 'menu' | 'test' | 'gallery';

export interface DeveloperProps {
  onBack(): void;
}

export function Developer({ onBack }: DeveloperProps) {
  const insets = usePageInsets();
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
    <Screen backdrop={false} scrim={false} style={pageStyles.root}>
      <PageHeader title="Developer" onBack={onBack} topInset={insets.paddingTop} />
      <ScrollView
        contentContainerStyle={[pageStyles.content, { paddingBottom: insets.paddingBottom }]}
      >
        <Card>
          <CardRow
            icon="term"
            title="Test screen"
            description="Native terminal and message box checks"
            trailing={<Icon name="ch" size={18} color={rd.faint} />}
            onPress={() => setView('test')}
          />
          <CardRow
            icon="eye"
            title="UI Gallery"
            description="Shared pieces with made-up content"
            trailing={<Icon name="ch" size={18} color={rd.faint} />}
            divider
            onPress={() => setView('gallery')}
          />
        </Card>
      </ScrollView>
    </Screen>
  );
}

import {
  DarkTheme,
  NavigationContainer,
  createNavigationContainerRef,
  useIsFocused,
} from '@react-navigation/native';
import type { NativeStackNavigationOptions, NativeStackScreenProps } from '@react-navigation/native-stack';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useEnvironments, useInbox } from './hooks';
import {
  NavContext,
  type AgentParams,
  type CardParams,
  type FileParams,
  type Nav,
  type TabName,
  type WebParams,
} from './routes.ts';
import {
  AgentScreen,
  CardScreen,
  FileScreen,
  InboxScreen,
  KanbanScreen,
  NewScreen,
  SpacesScreen,
  UsageScreen,
  WebScreen,
} from './screens';
import { openNewAgent, setTab, useTabsState } from './tabs-store';
import { FirstRunScreen, PairScreen } from '../screens/pairing';
import { MachinesScreen } from '../screens/machines';
import {
  TabBar,
  TabBarHeightProvider,
  colors,
  useKeyboardHeight,
  useOverlayOpen,
  type TabItem,
} from '../ui';

type CardRouteParams = CardParams & { environment?: string };

type RootStackParamList = {
  Welcome: undefined;
  Tabs: undefined;
  Agent: AgentParams;
  Card: CardRouteParams;
  File: FileParams;
  Web: WebParams;
  Machines: undefined;
  Pair: { link?: string } | undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const TAB_NAMES: readonly TabName[] = ['inbox', 'kanban', 'new', 'spaces', 'usage'];

const NAV_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.background,
    card: colors.background,
    text: colors.text,
    primary: colors.accent,
  },
};

const STACK_OPTIONS: NativeStackNavigationOptions = {
  headerShown: false,
  contentStyle: { backgroundColor: colors.background },
  animation: 'slide_from_right',
};

function TabsScreen() {
  const { tab, newKey, newParams } = useTabsState();
  const inbox = useInbox();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const covered = useOverlayOpen();
  const typing = useKeyboardHeight() > 0;
  const [barHeight, setBarHeight] = useState(64 + insets.bottom);
  const [visited, setVisited] = useState<readonly TabName[]>(() => [tab]);

  useEffect(() => {
    setVisited((previous) => (previous.includes(tab) ? previous : [...previous, tab]));
  }, [tab]);

  useEffect(() => {
    if (!focused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'inbox') return false;
      setTab('inbox');
      return true;
    });
    return () => subscription.remove();
  }, [focused, tab]);

  const waiting = inbox.sections.find((section) => section.key === 'blocked')?.cards.length ?? 0;
  const items: TabItem[] = [
    { value: 'inbox', label: 'Inbox', icon: 'inbox', badge: waiting },
    { value: 'kanban', label: 'Kanban', icon: 'board' },
    { value: 'new', label: 'New', icon: 'plus' },
    { value: 'spaces', label: 'Spaces', icon: 'spaces' },
    { value: 'usage', label: 'Usage', icon: 'usage' },
  ];

  const page = (name: TabName) => {
    switch (name) {
      case 'inbox':
        return <InboxScreen />;
      case 'kanban':
        return <KanbanScreen />;
      case 'new':
        return <NewScreen key={newKey} params={newParams} />;
      case 'spaces':
        return <SpacesScreen />;
      case 'usage':
        return <UsageScreen />;
    }
  };

  const shown = visited.includes(tab) ? visited : [...visited, tab];

  return (
    <View style={styles.tabsRoot}>
      <TabBarHeightProvider value={barHeight}>
      {TAB_NAMES.filter((name) => shown.includes(name)).map((name) => (
        <View
          key={name}
          style={[styles.tabPage, name === tab ? null : styles.tabPageHidden]}
        >
          {page(name)}
        </View>
      ))}
      </TabBarHeightProvider>
      {covered || typing ? null : (
        <View
          style={styles.tabBarWrap}
          onLayout={(event) => setBarHeight(event.nativeEvent.layout.height)}
        >
          <TabBar
            items={items}
            value={tab}
            onChange={(value) => setTab(value as TabName)}
            style={{ paddingBottom: 8 + insets.bottom }}
          />
        </View>
      )}
    </View>
  );
}

function AgentRoute({ route }: NativeStackScreenProps<RootStackParamList, 'Agent'>) {
  return <AgentScreen {...route.params} />;
}

function CardRoute({ route }: NativeStackScreenProps<RootStackParamList, 'Card'>) {
  return <CardScreen {...route.params} />;
}

function FileRoute({ route }: NativeStackScreenProps<RootStackParamList, 'File'>) {
  return <FileScreen {...route.params} />;
}

function WebRoute({ route }: NativeStackScreenProps<RootStackParamList, 'Web'>) {
  return <WebScreen {...route.params} />;
}

function PairRoute({ route }: NativeStackScreenProps<RootStackParamList, 'Pair'>) {
  const focused = useIsFocused();
  return <PairScreen link={route.params?.link} focused={focused} />;
}

export function AppNavigation() {
  const environments = useEnvironments();
  const navRef = useRef(createNavigationContainerRef<RootStackParamList>()).current;
  const [ready, setReady] = useState(false);
  const [pendingLink, setPendingLink] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    Linking.getInitialURL()
      .then((url) => {
        if (mounted && url) setPendingLink(url);
      })
      .catch(() => {});
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (url) setPendingLink(url);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!ready || !pendingLink) return;
    if (!navRef.isReady()) return;
    const link = pendingLink;
    setPendingLink(null);
    if (!link.toLowerCase().startsWith('missioncontrol://pair')) return;
    navRef.navigate('Pair', { link });
  }, [navRef, pendingLink, ready]);

  const nav = useMemo<Nav>(
    () => ({
      tab(name) {
        setTab(name);
        if (navRef.isReady() && navRef.canGoBack()) navRef.navigate('Tabs');
      },
      agent(params) {
        if (navRef.isReady()) navRef.navigate('Agent', params);
      },
      card(params) {
        if (navRef.isReady()) navRef.navigate('Card', params);
      },
      file(params) {
        if (navRef.isReady()) navRef.navigate('File', params);
      },
      web(params) {
        if (navRef.isReady()) navRef.navigate('Web', params);
      },
      newAgent(params) {
        openNewAgent(params);
        if (navRef.isReady() && navRef.canGoBack()) navRef.navigate('Tabs');
      },
      machines() {
        if (navRef.isReady()) navRef.navigate('Machines');
      },
      pair(link) {
        if (navRef.isReady()) navRef.navigate('Pair', link ? { link } : {});
      },
      back() {
        if (navRef.isReady() && navRef.canGoBack()) navRef.goBack();
        else setTab('inbox');
      },
    }),
    [navRef],
  );

  const onReady = useCallback(() => setReady(true), []);
  const hasMachines = environments.length > 0;

  return (
    <NavigationContainer ref={navRef} theme={NAV_THEME} onReady={onReady}>
      <NavContext.Provider value={nav}>
        <Stack.Navigator screenOptions={STACK_OPTIONS}>
          {hasMachines ? (
            <>
              <Stack.Screen name="Tabs" component={TabsScreen} />
              <Stack.Screen name="Agent" component={AgentRoute} />
              <Stack.Screen name="Card" component={CardRoute} />
              <Stack.Screen name="File" component={FileRoute} />
              <Stack.Screen name="Web" component={WebRoute} />
              <Stack.Screen name="Machines" component={MachinesScreen} />
            </>
          ) : (
            <Stack.Screen name="Welcome" component={FirstRunScreen} />
          )}
          {/* The key closes an open Pair screen once the first machine is added.
              Left open, its camera would scan the used code again. */}
          <Stack.Screen
            name="Pair"
            component={PairRoute}
            navigationKey={hasMachines ? 'main' : 'welcome'}
          />
        </Stack.Navigator>
      </NavContext.Provider>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  tabsRoot: {
    flex: 1,
    backgroundColor: colors.background,
  },
  tabPage: {
    flex: 1,
  },
  tabPageHidden: {
    display: 'none',
  },
  tabBarWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
});

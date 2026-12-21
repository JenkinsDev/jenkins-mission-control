import { SheetHost } from '../ui/SheetHost';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DarkTheme,
  NavigationContainer,
  createNavigationContainerRef,
  useIsFocused,
} from '@react-navigation/native';
import type { NativeStackNavigationOptions, NativeStackScreenProps } from '@react-navigation/native-stack';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Linking,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';

import { parseAlertLink } from './alert-links.ts';
import { openCalloutLink } from './callout-link.ts';
import { useEnvironments } from './hooks';
import {
  clearAgentNotifications,
  closeOpenAgent,
  setOpenAgent,
  subscribeNotificationLinks,
} from './notifications.ts';
import {
  NavContext,
  type AgentParams,
  type CardParams,
  type FileParams,
  type Nav,
  type WebParams,
} from './routes.ts';
import { AgentScreen, CardScreen, FileScreen, KanbanScreen, WebScreen } from './screens';
import { ShellContext, type PageIndex, type Shell } from './shell';
import {
  openNewAgent,
  pageForTab,
  setTab,
  tabForPage,
  useTabsState,
} from './tabs-store';
import { CalloutsScreen } from '../screens/callouts';
import { EnvironmentsScreen } from '../screens/environments';
import { FirstRunScreen, PairScreen } from '../screens/pairing';
import { HomeScreen } from '../screens/home';
import { MachinesScreen } from '../screens/machines';
import { SettingsScreen } from '../screens/settings';
import { PlusSheet, type PlusForm } from '../screens/plus';
import {
  TabBarHeightProvider,
  colors,
  rd,
} from '../ui';
import { Aurora, backgroundTouchHandlers } from '../ui/Aurora';
import { Dock } from '../ui/Dock';

type CardRouteParams = CardParams & { environment?: string };

type RootStackParamList = {
  Welcome: undefined;
  Tabs: undefined;
  Agent: AgentParams;
  Card: CardRouteParams;
  File: FileParams;
  Web: WebParams;
  Machines: undefined;
  Settings: undefined;
  Pair: { link?: string } | undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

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

// usePageInsets adds its own 16; the mock's page scroll padding-bottom is 110.
const PAGE_BOTTOM_CLEARANCE = 94;

// Agents, Callouts, Environments and Kanban.
const LAST_PAGE = 3;

function TabsScreen() {
  const { tab, newKey, newParams } = useTabsState();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const initialWidth = useWindowDimensions().width;
  const [width, setWidth] = useState(initialWidth);
  const widthRef = useRef(width);
  widthRef.current = width;

  const scrollRef = useRef<Animated.ScrollView>(null);
  const page = useSharedValue(0);
  const homeScrollY = useSharedValue(0);
  const [plus, setPlus] = useState<{ open: boolean; form: PlusForm | null }>({
    open: false,
    form: null,
  });
  const plusRef = useRef(plus);
  plusRef.current = plus;
  const targetPageRef = useRef<PageIndex>(0);

  const scrollToPage = useCallback((next: PageIndex) => {
    const w = widthRef.current;
    if (w <= 0) return;
    scrollRef.current?.scrollTo({ x: next * w, y: 0, animated: true });
  }, []);

  const goToPage = useCallback(
    (next: PageIndex) => {
      targetPageRef.current = next;
      setTab(tabForPage(next));
      scrollToPage(next);
    },
    [scrollToPage],
  );

  const syncPage = useCallback((raw: number) => {
    const next = Math.max(0, Math.min(LAST_PAGE, Math.round(raw))) as PageIndex;
    targetPageRef.current = next;
    setTab(tabForPage(next));
  }, []);

  const closePlus = useCallback(() => {
    setPlus({ open: false, form: null });
    const current = Math.max(0, Math.min(LAST_PAGE, Math.round(page.value))) as PageIndex;
    targetPageRef.current = current;
    setTab(tabForPage(current));
  }, [page]);

  const openAgentSheet = useCallback(() => {
    setPlus({ open: true, form: 'agent' });
    openNewAgent();
  }, []);

  const openPlus = useCallback(
    (form?: PlusForm) => {
      if (form === 'agent') {
        openAgentSheet();
        return;
      }
      setPlus({ open: true, form: form ?? null });
    },
    [openAgentSheet],
  );

  const changePlusForm = useCallback((form: PlusForm | null) => {
    setPlus((previous) => ({ ...previous, open: true, form }));
  }, []);

  useEffect(() => {
    if (tab === 'new') {
      setPlus((previous) =>
        previous.open && previous.form === 'agent'
          ? previous
          : { open: true, form: 'agent' },
      );
      return;
    }
    setPlus((previous) => (previous.open ? { open: false, form: null } : previous));
    const target = pageForTab(tab);
    if (target === null || targetPageRef.current === target) return;
    targetPageRef.current = target;
    scrollToPage(target);
  }, [tab, newKey, newParams, scrollToPage]);

  useEffect(() => {
    if (width > 0) {
      scrollRef.current?.scrollTo({
        x: Math.round(page.value) * width,
        y: 0,
        animated: false,
      });
    }
  }, [width, page]);

  useEffect(() => {
    if (!focused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (plusRef.current.open) return false;
      if (Math.round(page.value) === 0) return false;
      goToPage(0);
      return true;
    });
    return () => subscription.remove();
  }, [focused, goToPage, page]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const w = event.layoutMeasurement.width;
      if (w > 0) page.value = event.contentOffset.x / w;
    },
    onMomentumEnd: (event) => {
      const w = event.layoutMeasurement.width;
      if (w > 0) {
        const next = event.contentOffset.x / w;
        page.value = next;
        runOnJS(syncPage)(next);
      }
    },
  });

  const shell = useMemo<Shell>(
    () => ({
      page,
      homeScrollY,
      goTo: goToPage,
      openPlus,
    }),
    [page, homeScrollY, goToPage, openPlus],
  );

  const onRootLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width;
    if (next > 0 && next !== width) {
      widthRef.current = next;
      setWidth(next);
    }
  };

  return (
    <ShellContext.Provider value={shell}>
      <TabBarHeightProvider value={PAGE_BOTTOM_CLEARANCE}>
        <SheetHost>
        <View
          style={styles.tabsRoot}
          onLayout={onRootLayout}
          // These only watch the finger for the background. They never take the touch.
          onTouchStart={backgroundTouchHandlers.onTouchStart}
          onTouchMove={backgroundTouchHandlers.onTouchMove}
          onTouchEnd={backgroundTouchHandlers.onTouchEnd}
          onTouchCancel={backgroundTouchHandlers.onTouchCancel}
        >
          <Aurora />
          <Animated.ScrollView
            ref={scrollRef}
            style={styles.pages}
            contentContainerStyle={styles.pagesContent}
            horizontal
            pagingEnabled
            // On Agents, Callouts and Kanban, sideways swipes move between lanes (decision #18).
            // Pulling past the edge lane, or the dock, changes page. Two nested sideways scrollers
            // fight on Android. Agents is the tab named 'inbox' in tabs-store.
            scrollEnabled={tab !== 'kanban' && tab !== 'inbox' && tab !== 'callouts'}
            bounces={false}
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={onScroll}
          >
            <View style={[styles.page, { width }]}>
              <HomeScreen />
            </View>
            <View style={[styles.page, { width }]}>
              <CalloutsScreen />
            </View>
            {/* Agents, Callouts and Environments handle the status bar themselves, so they scroll under it. */}
            <View style={[styles.page, { width }]}>
              <EnvironmentsScreen />
            </View>
            <View style={[styles.page, { width, paddingTop: insets.top }]}>
              <View style={styles.pageBody}>
                <KanbanScreen />
              </View>
            </View>
          </Animated.ScrollView>
          <Dock />
          <PlusSheet
            open={plus.open}
            form={plus.form}
            agentKey={newKey}
            agentParams={newParams}
            onFormChange={changePlusForm}
            onOpenAgent={openAgentSheet}
            onClose={closePlus}
          />
        </View>
        </SheetHost>
      </TabBarHeightProvider>
    </ShellContext.Provider>
  );
}

function AgentRoute({ route }: NativeStackScreenProps<RootStackParamList, 'Agent'>) {
  const focused = useIsFocused();
  const { environment, terminal } = route.params;
  // The agent on screen gets no notification, and opening it clears the one it has.
  useEffect(() => {
    if (!focused) return;
    setOpenAgent(environment, terminal);
    void clearAgentNotifications(environment, terminal);
    return () => closeOpenAgent(environment, terminal);
  }, [focused, environment, terminal]);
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
    const unsubscribeNotifications = subscribeNotificationLinks((url) => {
      if (mounted) setPendingLink(url);
    });
    return () => {
      mounted = false;
      subscription.remove();
      unsubscribeNotifications();
    };
  }, []);

  useEffect(() => {
    if (!ready || !pendingLink) return;
    if (!navRef.isReady()) return;
    const link = pendingLink;
    setPendingLink(null);
    if (link.toLowerCase().startsWith('missioncontrol://pair')) {
      navRef.navigate('Pair', { link });
      return;
    }
    // Agent and callouts links come from notifications. They only navigate.
    const alert = parseAlertLink(link);
    if (!alert || !environments.some((record) => record.id === alert.environment)) return;
    if (alert.kind === 'agent') {
      navRef.navigate('Agent', { environment: alert.environment, terminal: alert.terminal });
      return;
    }
    const id = Number(alert.callout);
    setTab('callouts');
    if (navRef.canGoBack()) navRef.navigate('Tabs');
    if (Number.isInteger(id)) openCalloutLink({ machineId: alert.environment, id });
  }, [environments, navRef, pendingLink, ready]);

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
      settings() {
        if (navRef.isReady()) navRef.navigate('Settings');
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
              <Stack.Screen name="Settings" component={SettingsScreen} />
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
  pageBody: {
    flex: 1,
  },
  tabsRoot: {
    flex: 1,
    backgroundColor: rd.phone,
  },
  pages: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
  pagesContent: {
    height: '100%',
  },
  page: {
    height: '100%',
    overflow: 'hidden',
  },
});

import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  type ListRenderItem,
} from 'react-native';

import { useCore, useUsage } from '../../app/hooks';
import { useNav } from '../../app/routes';
import {
  Button,
  Chips,
  Empty,
  Icon,
  Panel,
  Row,
  Screen,
  TitleBar,
  colors,
  usePageInsets,
} from '../../ui';
import { MachineHeader } from './MachineHeader';
import { MachineNotice } from './MachineNotice';
import { MeterCard } from './MeterCard';
import { UsageSkeleton } from './UsageSkeleton';
import {
  buildMeterView,
  machineChips,
  usageSections,
  type MeterView,
  type UsageSection,
} from './format';
import { useMachineSummaries, type MachineSummary } from './useMachines';
import { useNow } from './useNow';

interface HeaderRow {
  kind: 'header';
  key: string;
  section: UsageSection;
}

interface MeterRow {
  kind: 'meter';
  key: string;
  view: MeterView;
  shared?: string;
}

interface NoticeRow {
  kind: 'notice';
  key: string;
  summary: MachineSummary;
}

type UsageRow = HeaderRow | MeterRow | NoticeRow;

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return 'Something went wrong.';
}

export function UsageScreen() {
  const { meters } = useUsage();
  const core = useCore();
  const nav = useNav();
  const summaries = useMachineSummaries();
  const now = useNow(30_000);
  const insets = usePageInsets();
  const [filter, setFilter] = useState('all');
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (pull: boolean): Promise<void> => {
      if (pull) setRefreshing(true);
      try {
        await core.usage.refresh();
        setError(null);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setInitialLoading(false);
        if (pull) setRefreshing(false);
      }
    },
    [core],
  );

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  const pair = useCallback(() => nav.pair(), [nav]);
  const retryMachine = useCallback(
    (id: string) => {
      core.connection(id)?.resume();
    },
    [core],
  );

  const severalMachines = summaries.length > 1;
  const activeFilter =
    filter !== 'all' && summaries.some((summary) => summary.id === filter) ? filter : 'all';

  const sections = useMemo(
    () => usageSections(meters, summaries, activeFilter),
    [meters, summaries, activeFilter],
  );
  const chips = useMemo(() => machineChips(meters, summaries), [meters, summaries]);

  const rows = useMemo<UsageRow[]>(() => {
    const byId = new Map(summaries.map((summary) => [summary.id, summary]));
    const out: UsageRow[] = [];
    for (const section of sections) {
      out.push({ kind: 'header', key: `header:${section.id}`, section });
      if (section.notice) {
        const summary = byId.get(section.id);
        if (summary) out.push({ kind: 'notice', key: `notice:${section.id}`, summary });
        continue;
      }
      for (const entry of section.meters) {
        out.push({
          kind: 'meter',
          key: `meter:${section.id}:${entry.meter.key}`,
          view: buildMeterView(entry.meter, now),
          shared: entry.shared || undefined,
        });
      }
    }
    return out;
  }, [sections, summaries, now]);

  const renderItem = useCallback<ListRenderItem<UsageRow>>(
    ({ item }) => {
      if (item.kind === 'header') {
        return <MachineHeader section={item.section} now={now} />;
      }
      if (item.kind === 'notice') {
        return (
          <MachineNotice
            summary={item.summary}
            now={now}
            onRetry={retryMachine}
            onPair={pair}
          />
        );
      }
      return <MeterCard view={item.view} showMachine={false} shared={item.shared} />;
    },
    [now, pair, retryMachine],
  );

  const anyOnline = summaries.some((summary) => summary.status === 'online');
  const anyConnecting = summaries.some((summary) => summary.status === 'connecting');
  const showLoading = initialLoading || (meters.length === 0 && anyConnecting);

  let emptyElement: ReactElement | null = null;
  if (showLoading) {
    emptyElement = <UsageSkeleton />;
  } else if (error) {
    emptyElement = (
      <Empty
        icon="usage"
        title="Couldn't refresh usage"
        message={error}
        actionLabel="Try again"
        onAction={() => void refresh(false)}
        style={styles.empty}
      />
    );
  } else if (summaries.length === 0) {
    emptyElement = (
      <Empty
        icon="usage"
        title="No machines yet"
        message="Pair a machine to see its usage."
        actionLabel="Pair a machine"
        onAction={pair}
        style={styles.empty}
      />
    );
  } else if (anyOnline || anyConnecting) {
    emptyElement = (
      <Empty
        icon="usage"
        title="No usage readings"
        message="Usage appears once a machine reports a plan. Pull down to refresh."
        actionLabel="Try again"
        onAction={() => void refresh(false)}
        style={styles.empty}
      />
    );
  }

  const headerElement = (
    <>
      <TitleBar title="Usage" />
      {severalMachines ? (
        <Chips items={chips} value={activeFilter} onChange={setFilter} />
      ) : null}
      {error && meters.length > 0 ? (
        <Panel>
          <Row
            divider={false}
            leading={<Icon name="usage" size={20} color={colors.muted} />}
            title="Couldn't refresh usage"
            subtitle={error}
            titleLines={3}
            descriptionLines={3}
            trailing={<Button label="Try again" onPress={() => void refresh(false)} />}
          />
        </Panel>
      ) : null}
    </>
  );

  return (
    <Screen>
      <FlatList
        data={showLoading ? [] : rows}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        ListHeaderComponent={headerElement}
        ListEmptyComponent={emptyElement ?? undefined}
        contentContainerStyle={insets}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            progressViewOffset={insets.paddingTop}
            refreshing={refreshing}
            onRefresh={() => void refresh(true)}
            tintColor={colors.text}
            colors={[colors.accent]}
            progressBackgroundColor={colors.sheet}
          />
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: {
    paddingTop: 48,
  },
});

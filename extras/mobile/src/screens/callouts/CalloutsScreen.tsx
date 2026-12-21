import { useCallback, useEffect, useMemo, useState } from 'react';

import { takeCalloutLink, useCalloutLink } from '../../app/callout-link.ts';
import { useCallouts } from '../../app/hooks.ts';
import { useShell } from '../../app/shell.ts';
import { rd } from '../../ui';
import { LanesPage, type LanesPageLane } from '../../ui/LanesPage.tsx';
import { CalloutSheet } from './CalloutSheet.tsx';
import { buildCalloutLanes, type CalloutItem } from './lanes.ts';
import { EarlierList, LaneDecisionCard, LaneEmpty, LaneNoteCard } from './LaneCards.tsx';
import { useNow } from './useNow.ts';

/** The Callouts page (round 32, phone A): Decisions, To read and Earlier, as lanes. */
export function CalloutsScreen() {
  const shell = useShell();
  const callouts = useCallouts();
  const now = useNow();
  const lanes = useMemo(() => buildCalloutLanes(callouts), [callouts]);
  const [selected, setSelected] = useState<{ machineId: string; id: number } | null>(null);

  // A tapped notification opens its callout here. The sheet appears once the callout has loaded.
  const link = useCalloutLink();
  useEffect(() => {
    if (!link) return;
    const next = takeCalloutLink();
    if (next) setSelected(next);
  }, [link]);

  const open = useCallback((item: CalloutItem) => {
    setSelected({ machineId: item.machineId, id: item.callout.id });
  }, []);

  // The sheet follows the live callout, so an answer or a read shows while it is open.
  const selectedCallout = useMemo(() => {
    if (!selected) return null;
    const machine = callouts.machines.find((entry) => entry.machineId === selected.machineId);
    const callout = machine?.callouts.find((entry) => entry.id === selected.id);
    return callout ? { machineId: selected.machineId, callout } : null;
  }, [callouts, selected]);

  const keyOf = (item: CalloutItem) => `${item.machineId}:${item.callout.id}`;

  const pageLanes: LanesPageLane[] = [
    {
      key: 'decisions',
      title: 'Decisions',
      color: rd.needs,
      count: lanes.decisions.length,
      content:
        lanes.decisions.length > 0 ? (
          lanes.decisions.map((item) => (
            <LaneDecisionCard key={keyOf(item)} item={item} now={now} onOpen={() => open(item)} />
          ))
        ) : (
          <LaneEmpty text="No decision is waiting on you." />
        ),
    },
    {
      key: 'read',
      title: 'To read',
      color: rd.read,
      count: lanes.unread.length,
      content:
        lanes.unread.length > 0 ? (
          lanes.unread.map((item) => (
            <LaneNoteCard key={keyOf(item)} item={item} now={now} onOpen={() => open(item)} />
          ))
        ) : (
          <LaneEmpty text="You have read every note." />
        ),
    },
    {
      key: 'earlier',
      title: 'Earlier',
      color: rd.idle,
      count: lanes.earlier.length,
      content:
        lanes.earlier.length > 0 ? (
          <EarlierList items={lanes.earlier} now={now} onOpen={open} />
        ) : (
          <LaneEmpty text="Nothing earlier yet." />
        ),
    },
  ];

  const labels = [
    { key: 'decisions', count: lanes.decisions.length, text: 'to decide' },
    { key: 'read', count: lanes.unread.length, text: 'to read' },
  ];

  return (
    <>
      <LanesPage
        title="Callouts"
        lanes={pageLanes}
        labels={labels}
        // Pulling right from Decisions goes back to Agents; left from Earlier goes on to Environments.
        onPullPastStart={() => shell.goTo(0)}
        onPullPastEnd={() => shell.goTo(2)}
        scrollY={shell.homeScrollY}
      />
      {selectedCallout ? (
        <CalloutSheet
          key={`${selectedCallout.machineId}:${selectedCallout.callout.id}`}
          machineId={selectedCallout.machineId}
          callout={selectedCallout.callout}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}

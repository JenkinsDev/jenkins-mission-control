import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { takeCalloutLink, useCalloutLink } from '../../app/callout-link.ts';
import { useCallouts, useCore } from '../../app/hooks.ts';
import { useShell } from '../../app/shell.ts';
import type { Callout, CalloutsSnapshot } from '../../core/callouts.ts';
import { rd } from '../../ui';
import { LanesPage, type LanesPageLane } from '../../ui/LanesPage.tsx';
import { MachineButton } from '../machines/MachineFilter.tsx';
import { useMachineSelection } from '../machines/selection.ts';
import { CalloutSheet } from './CalloutSheet.tsx';
import { buildCalloutLanes, type CalloutItem } from './lanes.ts';
import { EarlierList, LaneDecisionCard, LaneEmpty, LaneNoteCard } from './LaneCards.tsx';
import { useNow } from './useNow.ts';

interface SelectedCallout {
  machineId: string;
  id: number;
  /** The last callout seen for this selection, kept when the live lists no longer include it. */
  callout: Callout | null;
}

function findCallout(
  snapshot: CalloutsSnapshot,
  machineId: string,
  id: number,
): Callout | null {
  const machine = snapshot.machines.find((entry) => entry.machineId === machineId);
  return machine?.callouts.find((entry) => entry.id === id) ?? null;
}

/** The Callouts page (round 32, phone A): Decisions, To read and Earlier, as lanes. */
export function CalloutsScreen() {
  const shell = useShell();
  const core = useCore();
  const callouts = useCallouts();
  const { machines, choice, kinds, choose } = useMachineSelection();
  const now = useNow();
  const lanes = useMemo(() => buildCalloutLanes(callouts, choice), [callouts, choice]);
  const [selected, setSelected] = useState<SelectedCallout | null>(null);
  const attemptedRef = useRef(new Set<string>());

  // A tapped notification opens its callout here. The sheet appears once the callout has loaded.
  const link = useCalloutLink();
  useEffect(() => {
    if (!link) return;
    const next = takeCalloutLink();
    if (!next) return;
    attemptedRef.current.delete(`${next.machineId}:${next.id}`);
    setSelected({
      machineId: next.machineId,
      id: next.id,
      callout: findCallout(callouts, next.machineId, next.id),
    });
  }, [link]);

  const open = useCallback((item: CalloutItem) => {
    attemptedRef.current.delete(`${item.machineId}:${item.callout.id}`);
    setSelected({ machineId: item.machineId, id: item.callout.id, callout: item.callout });
  }, []);

  const close = useCallback(() => {
    attemptedRef.current.clear();
    setSelected(null);
  }, []);

  // The sheet follows the live callout, so an answer or a read shows while it is open.
  const selectedCallout = useMemo(() => {
    if (!selected) return null;
    const fresh = findCallout(callouts, selected.machineId, selected.id);
    const callout = fresh ?? selected.callout;
    return callout ? { machineId: selected.machineId, callout } : null;
  }, [callouts, selected]);

  const selectedOnline = useMemo(() => {
    if (!selected) return false;
    return (
      callouts.machines.find((entry) => entry.machineId === selected.machineId)?.online ?? false
    );
  }, [callouts, selected]);

  // Remember the live callout so a selection that drops out of the lists keeps showing it.
  useEffect(() => {
    if (!selected) return;
    const fresh = findCallout(callouts, selected.machineId, selected.id);
    if (!fresh || fresh === selected.callout) return;
    setSelected((previous) =>
      previous && previous.machineId === selected.machineId && previous.id === selected.id
        ? { ...previous, callout: fresh }
        : previous,
    );
  }, [callouts, selected]);

  // A link can point at a callout the lists do not hold. Ask the server for it once.
  useEffect(() => {
    if (!selected || selected.callout || !selectedOnline) return;
    if (findCallout(callouts, selected.machineId, selected.id)) return;
    const key = `${selected.machineId}:${selected.id}`;
    if (attemptedRef.current.has(key)) return;
    attemptedRef.current.add(key);
    void core.callouts.fetchCallout(selected.machineId, selected.id).then(
      (fetched) => {
        if (!fetched) return;
        setSelected((previous) =>
          previous && previous.machineId === selected.machineId && previous.id === selected.id
            ? { ...previous, callout: fetched }
            : previous,
        );
      },
      () => {},
    );
  }, [callouts, core, selected, selectedOnline]);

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
            <LaneDecisionCard
              key={keyOf(item)}
              item={item}
              machineKind={kinds.get(item.machineId)}
              now={now}
              onOpen={() => open(item)}
            />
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
            <LaneNoteCard
              key={keyOf(item)}
              item={item}
              machineKind={kinds.get(item.machineId)}
              now={now}
              onOpen={() => open(item)}
            />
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
          <EarlierList items={lanes.earlier} machineKinds={kinds} now={now} onOpen={open} />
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
        actions={
          <MachineButton machines={machines} choice={choice} onChoose={choose} />
        }
      />
      {selectedCallout ? (
        <CalloutSheet
          key={`${selectedCallout.machineId}:${selectedCallout.callout.id}`}
          machineId={selectedCallout.machineId}
          callout={selectedCallout.callout}
          onClose={close}
        />
      ) : null}
    </>
  );
}

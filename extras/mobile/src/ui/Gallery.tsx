import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  Backdrop,
  Button,
  Chips,
  Confirm,
  Empty,
  Field,
  Icon,
  IconButton,
  KeyRow,
  Panel,
  PanelTitle,
  ProgramIcon,
  Row,
  Screen,
  Segments,
  Sheet,
  Skeleton,
  SpaceMark,
  StatusMark,
  TabBar,
  Tag,
  TitleBar,
  UsageBar,
  colors,
  fontFamilies,
  radii,
  spacing,
  typography,
  type IconName,
  type KeyRowKey,
  type ProgramName,
  type TabItem,
} from './index';

export interface GalleryProps {
  onBack: () => void;
}

const noop = () => {};

const ICON_NAMES: readonly IconName[] = [
  'inbox',
  'board',
  'spaces',
  'usage',
  'plus',
  'back',
  'ch',
  'up',
  'dots',
  'term',
  'search',
  'stop',
  'laptop',
  'edit',
  'eye',
  'L',
  'U',
  'D',
  'R',
  'check',
  'desk',
  'folder',
  'scan',
  'clock',
];

const PROGRAMS: readonly { program: ProgramName; label: string }[] = [
  { program: 'claude', label: 'Claude' },
  { program: 'codex', label: 'Codex' },
  { program: 'opencode', label: 'OpenCode' },
  { program: 'cursor', label: 'Cursor' },
  { program: 'grok', label: 'Grok' },
  { program: 'antigravity', label: 'Antigravity' },
  { program: 'fish', label: 'Unknown (terminal)' },
];

const QUESTION_KEYS: readonly KeyRowKey[] = [
  { id: 'esc', label: 'esc', accessibilityLabel: 'Escape' },
  { id: '1', label: '1', accessibilityLabel: 'Option 1' },
  { id: '2', label: '2', accessibilityLabel: 'Option 2' },
  { id: '3', label: '3', accessibilityLabel: 'Option 3' },
  { id: 'left', icon: 'L', accessibilityLabel: 'Left' },
  { id: 'right', icon: 'R', accessibilityLabel: 'Right' },
  { id: 'up', icon: 'U', accessibilityLabel: 'Up' },
  { id: 'down', icon: 'D', accessibilityLabel: 'Down' },
];

const CONTROL_KEYS: readonly KeyRowKey[] = [
  { id: 'esc', label: 'esc', accessibilityLabel: 'Escape' },
  { id: 'left', icon: 'L', accessibilityLabel: 'Left' },
  { id: 'right', icon: 'R', accessibilityLabel: 'Right' },
  { id: 'space', label: 'space', accessibilityLabel: 'Space' },
  { id: 'enter', label: 'enter', wide: true, accessibilityLabel: 'Enter' },
];

const TABS: readonly TabItem[] = [
  { value: 'inbox', label: 'Inbox', icon: 'inbox', badge: 2 },
  { value: 'kanban', label: 'Kanban', icon: 'board' },
  { value: 'spaces', label: 'Spaces', icon: 'spaces', badge: 0 },
  { value: 'usage', label: 'Usage', icon: 'usage' },
];

const CHIP_ITEMS = [
  { value: 'backlog', label: 'Backlog', count: 9 },
  { value: 'progress', label: 'In progress', count: 3 },
  { value: 'review', label: 'Review', count: 2 },
  { value: 'done', label: 'Done', count: 14 },
];

const ICON_PAIR_OPTIONS = [
  { value: 'chat', label: 'Chat' },
  { value: 'terminal', label: 'Terminal' },
];

const KANBAN_SEGMENTS = [
  { value: 'board', label: 'Board' },
  { value: 'priority', label: 'Priority' },
  { value: 'dependencies', label: 'Dependencies' },
];

export function Gallery({ onBack }: GalleryProps) {
  const [sheetOpen, setSheetOpen] = useState(true);

  return (
    <Screen>
      <TitleBar title="UI Gallery" subtitle="Made-up content" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Panel>
          <PanelTitle title="Backdrop · Screen" />
          <View style={styles.section}>
            <View style={styles.screenPreview}>
              <Screen insets={false}>
                <TitleBar
                  title="Inbox"
                  actions={
                    <>
                      <IconButton icon="search" label="Search" onPress={noop} color={colors.white} />
                      <IconButton icon="plus" label="New agent" onPress={noop} color={colors.white} />
                    </>
                  }
                />
                <Panel>
                  <PanelTitle title="Needs you" count={1} tone="blocked" />
                  <Row
                    divider={false}
                    leading={<StatusMark status="blocked" style={styles.dotTop} />}
                    title="Settlement replay"
                    description="Which fills should count as settled?"
                    subtitle="Vega Omega · MacBook Pro"
                    meta="2m"
                    titleWeight="semibold"
                    onPress={noop}
                  />
                </Panel>
              </Screen>
            </View>
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="TitleBar" />
          <View style={styles.section}>
            <TitleBar
              title="2 need you"
              actions={
                <>
                  <IconButton icon="search" label="Search" onPress={noop} color={colors.white} />
                  <IconButton icon="plus" label="New agent" onPress={noop} color={colors.white} />
                </>
              }
            />
            <TitleBar title="Usage" />
            <TitleBar title="A longer screen title that wraps when the phone is narrow" />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="TitleBar" />
          <View style={styles.section}>
            <TitleBar
              title="Power analysis"
              subtitle="Vega Omega · MacBook Pro"
              onBack={noop}
              actions={<IconButton icon="dots" label="More actions" onPress={noop} />}
            />
            <TitleBar
              title="Terminal"
              subtitle="Power analysis · MacBook Pro"
              onBack={noop}
              actions={<IconButton icon="D" label="Hide terminal" onPress={noop} />}
            />
            <TitleBar title="Machines" onBack={noop} />
            <TitleBar
              title="Very long agent title that truncates"
              subtitle="A long machine name and space name"
              onBack={noop}
              actions={<IconButton icon="dots" label="More actions" onPress={noop} />}
            />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Panel · PanelTitle" count={4} />
          <View style={styles.section}>
            <PanelTitle title="Normal" style={styles.titleInset} />
            <PanelTitle title="Needs you" count={2} tone="blocked" style={styles.titleInset} />
            <PanelTitle title="Urgent" tone="urgent" style={styles.titleInset} />
            <PanelTitle title="High" count="3" tone="high" style={styles.titleInset} />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Row" count={5} />
          <Row
            divider={false}
            leading={<StatusMark status="blocked" style={styles.dotTop} />}
            title="Settlement replay"
            description="Which fills should count as settled?"
            subtitle="Vega Omega · MacBook Pro"
            meta="2m"
            titleWeight="semibold"
            onPress={noop}
          />
          <Row
            leading={<ProgramIcon program="codex" />}
            title="Check how many sessions the lift test needs"
            subtitle="VO-28 · In progress"
            titleWeight="medium"
            trailing={<Tag label="High" tone="high" />}
            onPress={noop}
          />
          <Row
            leading={<Icon name="desk" />}
            title="Desktop is offline"
            subtitle="Last seen 48 minutes ago, 3 agents"
            align="center"
            trailing={<Icon name="ch" size={16} color={colors.dim} />}
          />
          <Row
            title="Read only row"
            description="No press handler"
            subtitle="Plain view state"
            titleWeight="regular"
          />
          <Row
            title="Disabled action"
            subtitle="Actions are disabled while offline"
            onPress={noop}
            disabled
          />
          <Row
            title="Default line limits"
            description="A long description that stays on one line and ends with an ellipsis when it runs out of room."
            subtitle="A long subtitle that stays on one line and ends with an ellipsis when it runs out of room."
          />
          <Row
            title="A long title that wraps onto a third line because titleLines is three"
            titleLines={3}
            description="This description wraps onto two lines because descriptionLines is two, and the subtitle below follows the same limit."
            descriptionLines={2}
            subtitle="A long subtitle that wraps onto a second line with descriptionLines set to two."
            titleWeight="regular"
          />
        </Panel>

        <Panel>
          <PanelTitle title="StatusMark · ProgramIcon" />
          <View style={styles.section}>
            <View style={styles.wrapRow}>
              <View style={styles.inline}>
                <StatusMark status="blocked" />
                <Text style={styles.caption}>blocked</Text>
              </View>
              <View style={styles.inline}>
                <StatusMark status="working" />
                <Text style={styles.caption}>working</Text>
              </View>
              <View style={styles.inline}>
                <StatusMark status="done" />
                <Text style={styles.caption}>done</Text>
              </View>
              <View style={styles.inline}>
                <StatusMark status="idle" />
                <Text style={styles.caption}>idle</Text>
              </View>
            </View>
            <View style={styles.wrapRow}>
              {PROGRAMS.map((item) => (
                <View key={item.program} style={styles.inline}>
                  <ProgramIcon program={item.program} />
                  <Text style={styles.caption}>{item.label}</Text>
                </View>
              ))}
              <View style={styles.inline}>
                <ProgramIcon program="claude" size={32} />
                <Text style={styles.caption}>size 32</Text>
              </View>
            </View>
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="SpaceMark" />
          <View style={[styles.section, styles.wrapRow]}>
            {[
              { name: 'Vega Omega', color: 'ansi4' },
              { name: 'mission-control', color: 'ansi5' },
              { name: 'app', color: '#f2b36b' },
              { name: 'render-jobs', color: 'ansi2' },
              { name: 'Urgent', color: 'ansi1' },
              { name: 'Legacy', color: 'ansi3' },
              { name: 'Papers', color: 'ansi7' },
              { name: 'Default', color: undefined },
            ].map((item) => (
              <View key={item.name} style={styles.inline}>
                <SpaceMark name={item.name} color={item.color} />
                <Text style={styles.caption}>{item.color ?? 'ansi6 (default)'}</Text>
              </View>
            ))}
            <View style={styles.inline}>
              <SpaceMark name="Big" color="ansi4" size={44} />
              <Text style={styles.caption}>size 44</Text>
            </View>
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="KeyRow" />
          <View style={styles.keySamples}>
            <KeyRow keys={QUESTION_KEYS} onKey={noop} />
            <KeyRow keys={CONTROL_KEYS} onKey={noop} />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Icon" />
          <View style={[styles.section, styles.iconGrid]}>
            {ICON_NAMES.map((name) => (
              <View key={name} style={styles.iconCell}>
                <Icon name={name} />
                <Text style={styles.iconLabel}>{name}</Text>
              </View>
            ))}
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Button" />
          <View style={[styles.section, styles.wrapRow]}>
            <Button label="Start an agent" variant="primary" onPress={noop} />
            <Button label="Scan a code" variant="primary" icon="scan" onPress={noop} />
            <Button label="Pair" variant="plain" onPress={noop} />
            <Button label="Try again" variant="plain" icon="edit" onPress={noop} />
            <Button label="Disabled primary" variant="primary" onPress={noop} disabled />
            <Button label="Disabled plain" variant="plain" onPress={noop} disabled />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="IconButton" />
          <View style={[styles.section, styles.wrapRow]}>
            <IconButton icon="search" label="Search" onPress={noop} />
            <IconButton icon="dots" label="More actions" onPress={noop} color={colors.white} />
            <IconButton icon="plus" label="New agent" onPress={noop} disabled />
            <IconButton icon="back" label="Back" onPress={noop} color={colors.tabSelectedIcon} />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Segments" />
          <View style={styles.section}>
            <Segments options={ICON_PAIR_OPTIONS} value="chat" onChange={noop} />
            <Segments options={ICON_PAIR_OPTIONS} value="terminal" onChange={noop} />
            <Segments options={KANBAN_SEGMENTS} value="priority" onChange={noop} />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Chips" />
          <View style={styles.chipsSection}>
            <Chips items={CHIP_ITEMS} value="progress" onChange={noop} />
            <Chips items={CHIP_ITEMS} value="review" onChange={noop} />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Tag" />
          <View style={[styles.section, styles.wrapRow]}>
            <Tag label="After VO-31" />
            <Tag label="Urgent" tone="urgent" />
            <Tag label="High" tone="high" />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Field" />
          <View style={styles.section}>
            <Field label="Machine" placeholder="What should it do?" />
            <Field label="Selected machine" value="MacBook Pro" onChangeText={noop} />
            <Field label="Short multiline" value="One short line." onChangeText={noop} multiline />
            <Field
              label="First message (grows, then scrolls at 140)"
              value={
                'Run the replay for November with only confirmed fills, then compare the daily totals with the report we sent.\nCheck weekend sessions separately, then summarize the differences between confirmed and pending fills for each day so the message is long enough to hit the maximum height and scroll.'
              }
              onChangeText={noop}
              multiline
              maxHeight={140}
            />
            <Field label="Disabled field" value="Offline" editable={false} />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Sheet" />
          <View style={styles.section}>
            <View style={styles.sheetPreview}>
              {sheetOpen ? (
                <Sheet title="New agent" onClose={() => setSheetOpen(false)}>
                  <Field label="First message" placeholder="What should it do?" multiline />
                  <Button label="Start" variant="primary" onPress={noop} style={styles.gapTop} />
                </Sheet>
              ) : (
                <View style={styles.sheetClosed}>
                  <Button
                    label="Open sheet preview"
                    variant="plain"
                    onPress={() => setSheetOpen(true)}
                  />
                </View>
              )}
            </View>
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="TabBar" />
          <View style={styles.section}>
            <TabBar items={TABS} value="inbox" onChange={noop} />
            <TabBar items={TABS} value="usage" onChange={noop} />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="UsageBar" />
          <View style={styles.section}>
            <UsageBar label="This session" percent={62} reset="at 4:10 PM" />
            <UsageBar label="This week" percent={28} reset="on Friday" />
            <UsageBar label="This month" percent={9} reset="on January 1" />
            <UsageBar label="Empty" percent={0} reset="tomorrow" />
            <UsageBar label="Full" percent={100} reset="in 2 hours" />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Skeleton" />
          <View style={styles.section}>
            <Skeleton height={42} />
            <View style={styles.skeletonRow}>
              <Skeleton width={130} height={42} />
              <Skeleton width={150} height={42} />
            </View>
            <Skeleton width={96} height={42} />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Empty" />
          <View style={styles.section}>
            <Empty
              icon="inbox"
              title="No agents"
              message="Start an agent from desktop or use New."
            />
            <Empty
              icon="search"
              title="Could not load this machine"
              message="The bridge did not answer."
              actionLabel="Try again"
              onAction={noop}
            />
          </View>
        </Panel>

        <Panel>
          <PanelTitle title="Confirm" />
          <View style={styles.section}>
            <View style={styles.confirmPreview}>
              <Backdrop />
              <Confirm
                title="Close this agent?"
                message="Its terminal keeps running on the desktop."
                confirmLabel="Close agent"
                cancelLabel="Keep open"
                onConfirm={noop}
                onCancel={noop}
              />
            </View>
          </View>
        </Panel>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: spacing.x24,
  },
  section: {
    padding: spacing.panelPadding,
    gap: spacing.x12,
  },
  chipsSection: {
    paddingTop: 0,
    paddingBottom: spacing.x4,
  },
  screenPreview: {
    height: 320,
    borderRadius: radii.panel,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.panelBorder,
  },
  sheetPreview: {
    height: 380,
    borderRadius: radii.panel,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  keySamples: {
    paddingBottom: spacing.x12,
  },
  sheetClosed: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmPreview: {
    position: 'relative',
    height: 280,
    borderRadius: radii.panel,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  dotTop: {
    marginTop: 6,
  },
  titleInset: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.x12,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  caption: {
    ...typography.small,
    color: colors.muted,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x8,
  },
  iconCell: {
    width: 64,
    alignItems: 'center',
    gap: spacing.x4,
    paddingVertical: spacing.x4,
  },
  iconLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.dim,
  },
  skeletonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x8,
  },
  gapTop: {
    marginTop: spacing.x16,
  },
});

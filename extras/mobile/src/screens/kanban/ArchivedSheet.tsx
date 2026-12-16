import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Panel, Sheet, colors, fontFamilies, spacing, typography } from '../../ui/index';
import type { CardSummary, ProjectWithCount } from './types.ts';

export interface ArchivedSheetProps {
  cards: readonly CardSummary[];
  projects: readonly ProjectWithCount[];
  busy: boolean;
  error: string | null;
  onOpenCard: (card: CardSummary) => void;
  onRestoreCard: (card: CardSummary) => void;
  onDeleteCard: (card: CardSummary) => void;
  onRestoreProject: (project: ProjectWithCount) => void;
  onDeleteProject: (project: ProjectWithCount) => void;
  onClose: () => void;
}

export function ArchivedSheet({
  cards,
  projects,
  busy,
  error,
  onOpenCard,
  onRestoreCard,
  onDeleteCard,
  onRestoreProject,
  onDeleteProject,
  onClose,
}: ArchivedSheetProps) {
  const empty = cards.length === 0 && projects.length === 0;
  return (
    <Sheet title="Archived" onClose={onClose}>
      {empty ? <Text style={styles.empty}>No archived cards or projects.</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {cards.length ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Archived cards <Text style={styles.count}>{cards.length}</Text>
          </Text>
          <Panel style={styles.panel}>
            {cards.map((card, index) => (
              <View key={card.id} style={[styles.cardRow, index > 0 ? styles.divider : null]}>
                <Pressable
                  style={styles.cardMain}
                  onPress={() => onOpenCard(card)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${card.id} ${card.title}`}
                >
                  <Text style={styles.cardId}>{card.id}</Text>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {card.title}
                  </Text>
                </Pressable>
                <View style={styles.actions}>
                  <Button
                    label="Restore"
                    onPress={() => onRestoreCard(card)}
                    disabled={busy}
                    style={styles.smallButton}
                  />
                  <Button
                    label="Delete"
                    onPress={() => onDeleteCard(card)}
                    disabled={busy}
                    style={styles.smallButton}
                  />
                </View>
              </View>
            ))}
          </Panel>
        </View>
      ) : null}
      {projects.length ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Archived projects <Text style={styles.count}>{projects.length}</Text>
          </Text>
          <Panel style={styles.panel}>
            {projects.map((project, index) => (
              <View key={project.id} style={[styles.projectRow, index > 0 ? styles.divider : null]}>
                <View style={styles.projectBody}>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {project.name}
                  </Text>
                  <Text style={styles.detail}>
                    {project.cards} {project.cards === 1 ? 'card' : 'cards'}
                  </Text>
                </View>
                <View style={styles.actions}>
                  <Button
                    label="Restore"
                    onPress={() => onRestoreProject(project)}
                    disabled={busy}
                    style={styles.smallButton}
                  />
                  <Button
                    label="Delete"
                    onPress={() => onDeleteProject(project)}
                    disabled={busy}
                    style={styles.smallButton}
                  />
                </View>
              </View>
            ))}
          </Panel>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  empty: {
    ...typography.small,
    color: colors.dim,
    marginBottom: spacing.x12,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginBottom: spacing.x12,
  },
  section: {
    gap: spacing.x8,
    marginBottom: spacing.x16,
  },
  sectionTitle: {
    ...typography.label,
    color: colors.muted,
  },
  count: {
    ...typography.body,
    color: colors.dim,
  },
  panel: {
    marginHorizontal: 0,
    marginBottom: 0,
  },
  cardRow: {
    paddingHorizontal: spacing.panelPadding,
    paddingVertical: spacing.x12,
    gap: spacing.x8,
  },
  projectRow: {
    paddingHorizontal: spacing.panelPadding,
    paddingVertical: spacing.x12,
    gap: spacing.x8,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  cardMain: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  cardId: {
    ...typography.small,
    color: colors.dim,
  },
  cardTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
    flex: 1,
    minWidth: 0,
  },
  projectBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  detail: {
    ...typography.small,
    color: colors.dim,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x8,
  },
  smallButton: {
    minHeight: 44,
    paddingHorizontal: spacing.x12,
  },
});

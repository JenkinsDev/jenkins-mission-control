import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Button,
  Field,
  Icon,
  IconButton,
  Sheet,
  colors,
  fontFamilies,
  radii,
  spacing,
  typography,
} from '../../ui/index';
import type { ProjectWithCount } from './types.ts';

export interface ProjectSheetProps {
  projects: readonly ProjectWithCount[];
  selectedId: string | null;
  archivedCount: number;
  canColumns: boolean;
  onSelect: (id: string) => void;
  onCreate: (name: string) => void;
  onActions: (project: ProjectWithCount) => void;
  onColumns: () => void;
  onArchived: () => void;
  onClose: () => void;
  busy: boolean;
  error: string | null;
}

export function ProjectSheet({
  projects,
  selectedId,
  archivedCount,
  canColumns,
  onSelect,
  onCreate,
  onActions,
  onColumns,
  onArchived,
  onClose,
  busy,
  error,
}: ProjectSheetProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  if (creating) {
    return (
      <Sheet title="New project" onClose={onClose}>
        <Field
          label="Project name"
          value={name}
          onChangeText={setName}
          placeholder="Vega Omega"
          editable={!busy}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <Button
            label="Cancel"
            onPress={() => {
              setCreating(false);
              setName('');
            }}
            disabled={busy}
          />
          <Button
            label="Create project"
            variant="primary"
            onPress={() => onCreate(name.trim())}
            disabled={busy || !name.trim()}
          />
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet title="Projects" onClose={onClose}>
      <View style={styles.panel}>
        {projects.map((project, index) => {
          const selected = project.id === selectedId;
          return (
            <View key={project.id} style={[styles.row, index > 0 ? styles.divider : null]}>
              <Pressable
                style={styles.main}
                onPress={() => onSelect(project.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <View style={styles.body}>
                  <Text style={styles.name}>{project.name}</Text>
                  <Text style={styles.detail}>
                    {project.id} · {project.cards} {project.cards === 1 ? 'card' : 'cards'}
                  </Text>
                </View>
                {selected ? <Icon name="check" size={18} color={colors.accent} /> : null}
              </Pressable>
              <IconButton
                icon="dots"
                label={`Actions for ${project.name}`}
                onPress={() => onActions(project)}
                disabled={busy}
              />
            </View>
          );
        })}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.buttons}>
        <Button
          label="New project"
          icon="plus"
          onPress={() => {
            setCreating(true);
            setName('');
          }}
          disabled={busy}
        />
        {canColumns ? <Button label="Columns" onPress={onColumns} disabled={busy} /> : null}
        <Button
          label={archivedCount > 0 ? `Archived ${archivedCount}` : 'Archived'}
          onPress={onArchived}
          disabled={busy}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: radii.panel,
    overflow: 'hidden',
    marginBottom: spacing.x12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: spacing.x4,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  main: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingLeft: spacing.panelPadding,
    paddingRight: spacing.x8,
    paddingVertical: spacing.x12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  pressed: {
    backgroundColor: colors.raised,
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  detail: {
    ...typography.small,
    color: colors.dim,
    marginTop: 2,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginBottom: spacing.x12,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.x8,
    marginTop: spacing.x16,
    marginBottom: spacing.x12,
  },
  buttons: {
    gap: spacing.x8,
    marginBottom: spacing.x12,
  },
});

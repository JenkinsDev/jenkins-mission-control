import { StyleSheet } from 'react-native';

import { colors, fontFamilies, radii, spacing, typography } from '../../ui';

export const accentTint = 'rgba(167, 139, 250, 0.14)';

export const styles = StyleSheet.create({
  page: {
    paddingHorizontal: spacing.screenEdge,
  },
  label: {
    ...typography.small,
    color: colors.muted,
    marginTop: spacing.x16,
    marginBottom: 7,
  },
  modelLabelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.x8,
    marginTop: spacing.x16,
    marginBottom: 7,
  },
  modelLabel: {
    ...typography.small,
    color: colors.muted,
  },
  modelId: {
    ...typography.small,
    color: colors.muted,
  },
  labelFirst: {
    ...typography.small,
    color: colors.muted,
    marginTop: 2,
    marginBottom: 7,
  },
  hint: {
    ...typography.small,
    color: colors.dim,
    marginTop: spacing.x8,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginTop: spacing.x8,
  },
  notice: {
    marginTop: spacing.x16,
    gap: spacing.x8,
  },
  noticeText: {
    ...typography.small,
    color: colors.muted,
  },
  noticeButton: {
    alignSelf: 'flex-start',
  },
  picks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x8,
  },
  pick: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.chip,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
    maxWidth: '100%',
  },
  pickSelected: {
    borderColor: colors.accent,
    backgroundColor: accentTint,
  },
  pickPressed: {
    opacity: 0.7,
  },
  pickDisabled: {
    opacity: 0.5,
  },
  pickLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    flexShrink: 1,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    flexShrink: 0,
  },
  folderPath: {
    ...typography.small,
    color: colors.dim,
    marginTop: spacing.x8,
  },
  listRow: {
    width: '100%',
    minHeight: 60,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: radii.button,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x12,
    marginBottom: spacing.x8,
  },
  listRowSelected: {
    borderColor: colors.accent,
    backgroundColor: accentTint,
    marginBottom: 0,
  },
  listRowPressed: {
    opacity: 0.7,
  },
  listRowDisabled: {
    opacity: 0.5,
  },
  listBody: {
    flex: 1,
    minWidth: 0,
  },
  listName: {
    ...typography.medium,
    color: colors.text,
  },
  listDetail: {
    ...typography.small,
    color: colors.dim,
  },
  changeLabel: {
    ...typography.small,
    color: colors.muted,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x8,
  },
  folderResults: {
    marginTop: spacing.x12,
    gap: 0,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: spacing.x8,
  },
  startButton: {
    width: '100%',
    minHeight: 52,
    marginTop: 10,
  },
  secondaryButton: {
    width: '100%',
    marginTop: spacing.x8,
  },
});

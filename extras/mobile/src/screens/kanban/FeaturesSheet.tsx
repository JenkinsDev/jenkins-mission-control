import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, Sheet, fontFamilies, rd } from '../../ui/index';
import {
  BackLink,
  FeatureRow,
  FeatureStateText,
  NewFeatureForm,
  SectionTitle,
  SheetButton,
  featureStyles,
} from './FeatureParts';
import { archivedText, columnCounts, featureSections, lastActivityText } from './features.ts';
import type { Board, Feature } from './types.ts';

// The Features sheet from version 3 of features-r2.html: the list in its groups, one feature's
// page with Archive, New feature, and the archived features with Restore. There is no Close
// out button; Nothing left is only a state.

type SheetView = { name: 'list' } | { name: 'archived' } | { name: 'new' } | { name: 'feature'; id: number };

export interface FeaturesSheetProps {
  board: Board;
  pickedSlug: string | null;
  online: boolean;
  busy: boolean;
  now: number;
  onPick: (slug: string) => void;
  onCreate: (slug: string, title: string) => Promise<string | null>;
  onSetArchived: (feature: Feature, archived: boolean) => Promise<string | null>;
  onClose: () => void;
}

export function FeaturesSheet({
  board,
  pickedSlug,
  online,
  busy,
  now,
  onPick,
  onCreate,
  onSetArchived,
  onClose,
}: FeaturesSheetProps) {
  const [view, setView] = useState<SheetView>({ name: 'list' });
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const features = board.features ?? [];
  const archived = board.archived_features ?? [];
  const canChange = online && !busy;

  const go = (next: SheetView) => {
    setError(null);
    setConfirming(false);
    setView(next);
  };

  let content;
  if (view.name === 'new') {
    content = (
      <>
        <BackLink label="Features" onPress={() => go({ name: 'list' })} />
        <Text style={featureStyles.eyebrow}>{board.project.name}</Text>
        <Text style={featureStyles.heading}>New feature</Text>
        <NewFeatureForm
          busy={busy}
          online={online}
          error={error}
          onCreate={(slug, title) => {
            setError(null);
            void onCreate(slug, title).then((problem) => {
              if (problem) setError(problem);
              else go({ name: 'list' });
            });
          }}
        />
      </>
    );
  } else if (view.name === 'archived') {
    content = (
      <>
        <BackLink label="Features" onPress={() => go({ name: 'list' })} />
        <Text style={featureStyles.heading}>Archived features</Text>
        {error ? <Text style={featureStyles.error}>{error}</Text> : null}
        {archived.length ? (
          <View style={styles.panel}>
            {archived.map((feature, index) => (
              <View key={feature.id} style={[styles.archivedRow, index > 0 ? styles.divider : null]}>
                <View style={styles.body}>
                  <Text style={styles.archivedTitle}>{feature.title}</Text>
                  <Text style={styles.archivedSub}>{archivedText(feature, now)}</Text>
                </View>
                <Pressable
                  style={[styles.restore, !canChange ? styles.disabled : null]}
                  disabled={!canChange}
                  onPress={() => {
                    setError(null);
                    void onSetArchived(feature, false).then(setError);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Restore ${feature.title}`}
                >
                  <Text style={styles.restoreText}>Restore</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : (
          <Text style={featureStyles.text}>No archived features.</Text>
        )}
      </>
    );
  } else if (view.name === 'feature') {
    const feature = features.find((item) => item.id === view.id);
    if (!feature) {
      content = (
        <>
          <BackLink label="Features" onPress={() => go({ name: 'list' })} />
          <Text style={featureStyles.text}>This feature is no longer on the board.</Text>
        </>
      );
    } else {
      const last = lastActivityText(feature, now);
      content = (
        <>
          <BackLink label="Features" onPress={() => go({ name: 'list' })} />
          <Text style={featureStyles.eyebrow}>{feature.slug}</Text>
          <Text style={featureStyles.heading}>{feature.title}</Text>
          <FeatureStateText feature={feature} now={now} />
          {last ? <Text style={featureStyles.eyebrow}>{last}</Text> : null}
          {feature.cards.length ? (
            <View style={styles.counts}>
              {columnCounts(board, feature).map((column) => (
                <View key={column.id} style={styles.count}>
                  <Text style={styles.countNumber}>{column.count}</Text>
                  <Text style={styles.countName}>{column.name}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={featureStyles.text}>Link cards to it from a card.</Text>
          )}
          {error ? <Text style={featureStyles.error}>{error}</Text> : null}
          {confirming ? (
            <>
              <Text style={featureStyles.text}>
                {`Archive ${feature.title}? It leaves the board, the counts and the card pickers. Its ${
                  feature.cards.length === 1 ? '1 card stays' : `${feature.cards.length} cards stay`
                } where they are. You can restore it from Archived features.`}
              </Text>
              <SheetButton
                label="Archive"
                tone="warn"
                disabled={!canChange}
                onPress={() => {
                  setError(null);
                  void onSetArchived(feature, true).then((problem) => {
                    if (problem) setError(problem);
                    else go({ name: 'list' });
                  });
                }}
              />
              <SheetButton label="Cancel" onPress={() => setConfirming(false)} />
            </>
          ) : (
            <SheetButton label="Archive feature" disabled={!online} onPress={() => setConfirming(true)} />
          )}
        </>
      );
    }
  } else {
    const sections = featureSections(features);
    content = (
      <>
        <Text style={featureStyles.eyebrow}>{board.project.name}</Text>
        <Text style={featureStyles.heading}>Features</Text>
        {sections.length ? null : <Text style={featureStyles.text}>No features yet.</Text>}
        {sections.map((section) => (
          <View key={section.key}>
            <SectionTitle title={section.title} count={section.features.length} />
            {section.features.map((feature) => (
              <FeatureRow
                key={feature.id}
                feature={feature}
                now={now}
                picked={feature.slug === pickedSlug}
                showLast
                onPress={() => onPick(feature.slug)}
                onMore={() => go({ name: 'feature', id: feature.id })}
              />
            ))}
          </View>
        ))}
        <SheetButton label="New feature" icon="plus" disabled={!online} onPress={() => go({ name: 'new' })} />
        <Pressable
          style={styles.archivedLink}
          onPress={() => go({ name: 'archived' })}
          accessibilityRole="button"
          accessibilityLabel={`Archived features, ${archived.length}`}
        >
          <Text style={styles.archivedLinkText}>
            Archived features <Text style={styles.archivedLinkCount}>{archived.length}</Text>
          </Text>
          <Icon name="ch" size={16} color={rd.dim} />
        </Pressable>
      </>
    );
  }

  return <Sheet onClose={onClose}>{content}</Sheet>;
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    minWidth: 0,
  },
  disabled: {
    opacity: 0.5,
  },
  panel: {
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  archivedTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 21,
    color: rd.text,
  },
  archivedSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  restore: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 18,
    color: rd.text,
  },
  counts: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  count: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  countNumber: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 18,
    lineHeight: 23,
    color: rd.text,
  },
  countName: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  archivedLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    paddingVertical: 12,
    paddingHorizontal: 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  archivedLinkText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 14.5,
    lineHeight: 19,
    color: rd.muted,
  },
  archivedLinkCount: {
    fontFamily: fontFamilies.regular,
    color: rd.faint,
  },
});

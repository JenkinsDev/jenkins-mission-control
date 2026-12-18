import { useState } from 'react';
import { Text } from 'react-native';

import { Sheet } from '../../ui/index';
import { BackLink, FeatureRow, NewFeatureForm, SheetButton, featureStyles } from './FeatureParts';
import { orderedFeatures, toggleFeature } from './features.ts';
import type { CardSummary, Feature } from './types.ts';

// "Which features is this card in?" Each tick sends the card's whole list to the server.

export interface CardFeaturesSheetProps {
  card: CardSummary;
  projectName: string;
  features: readonly Feature[];
  online: boolean;
  busy: boolean;
  now: number;
  onSet: (features: string[]) => Promise<string | null>;
  onCreate: (slug: string, title: string) => Promise<string | null>;
  onClose: () => void;
}

export function CardFeaturesSheet({
  card,
  projectName,
  features,
  online,
  busy,
  now,
  onSet,
  onCreate,
  onClose,
}: CardFeaturesSheetProps) {
  const [making, setMaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = card.features ?? [];

  if (making) {
    return (
      <Sheet onClose={onClose}>
        <BackLink
          label={`Features of ${card.id}`}
          onPress={() => {
            setError(null);
            setMaking(false);
          }}
        />
        <Text style={featureStyles.eyebrow}>{projectName}</Text>
        <Text style={featureStyles.heading}>New feature</Text>
        <NewFeatureForm
          busy={busy}
          online={online}
          error={error}
          onCreate={(slug, title) => {
            setError(null);
            void onCreate(slug, title).then((problem) => {
              if (problem) setError(problem);
              else setMaking(false);
            });
          }}
        />
      </Sheet>
    );
  }

  return (
    <Sheet onClose={onClose}>
      <Text style={featureStyles.eyebrow}>{`${card.id} · Features`}</Text>
      <Text style={featureStyles.heading}>Which features is this card in?</Text>
      {orderedFeatures(features).map((feature) => (
        <FeatureRow
          key={feature.id}
          feature={feature}
          now={now}
          checked={current.includes(feature.slug)}
          disabled={!online || busy}
          onPress={() => {
            setError(null);
            void onSet(toggleFeature(current, feature.slug)).then(setError);
          }}
        />
      ))}
      {features.length ? null : <Text style={featureStyles.text}>No features yet.</Text>}
      {error ? <Text style={featureStyles.error}>{error}</Text> : null}
      <Text style={featureStyles.note}>Archived features can't be picked. Restore one first.</Text>
      <SheetButton label="New feature" icon="plus" disabled={!online} onPress={() => setMaking(true)} />
      <SheetButton label="Done" tone="go" onPress={onClose} />
    </Sheet>
  );
}

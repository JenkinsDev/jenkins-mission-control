import { useMemo, useRef } from 'react';
import { PanResponder, type GestureResponderHandlers } from 'react-native';

// How far, or how fast, a pull on a sheet's handle has to go before letting go closes it.
const DISMISS_DISTANCE = 90;
const DISMISS_VELOCITY = 0.6;

/**
 * Drag a sheet down by its handle. `onDrag` gets how far down the finger is (never below 0)
 * so the sheet can follow it. Letting go far or fast enough calls `onDismiss`, which
 * animates the sheet away from where it is; otherwise `onRestore` settles it back.
 */
export function useSheetDrag(
  onDrag: (dy: number) => void,
  onDismiss: () => void,
  onRestore: () => void,
): GestureResponderHandlers {
  const actions = useRef({ onDrag, onDismiss, onRestore });
  actions.current = { onDrag, onDismiss, onRestore };

  return useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, gesture) => {
          actions.current.onDrag(Math.max(0, gesture.dy));
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > DISMISS_DISTANCE || gesture.vy > DISMISS_VELOCITY) {
            actions.current.onDismiss();
          } else {
            actions.current.onRestore();
          }
        },
        onPanResponderTerminate: () => actions.current.onRestore(),
      }).panHandlers,
    [],
  );
}

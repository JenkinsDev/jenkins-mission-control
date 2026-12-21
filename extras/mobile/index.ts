// The notification task is defined first, so a push that starts the app in the background finds it.
import './src/app/alert-task';

import { registerRootComponent } from 'expo';
import { createElement, type ComponentType } from 'react';

// A push can start the app with no screen. The app, and with it the core that connects to every
// machine, loads only when the root first renders, so a headless start opens no sockets.
function Root(props: Record<string, unknown>) {
  const App = (require('./App') as { default: ComponentType<Record<string, unknown>> }).default;
  return createElement(App, props);
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => Root);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(Root);

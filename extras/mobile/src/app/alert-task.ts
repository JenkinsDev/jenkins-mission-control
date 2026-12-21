import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { checkAlerts, pushEnvironment } from './notifications.ts';

/**
 * Runs for each data-only push, also when the app is closed. The push names a machine and
 * nothing else; the task asks that machine what is open and posts or clears notifications.
 * It is defined when this module loads, so index.ts imports it before the app.
 */
export const ALERT_TASK = 'mission-control-alerts';

TaskManager.defineTask<Notifications.NotificationTaskPayload>(ALERT_TASK, async ({ data }) => {
  // A tap on a notification also reaches the task on Android. Navigation handles taps.
  if (data && typeof data === 'object' && 'actionIdentifier' in data) {
    return Notifications.BackgroundNotificationTaskResult.NoData;
  }
  const environment = pushEnvironment(data);
  if (!environment) return Notifications.BackgroundNotificationTaskResult.NoData;
  try {
    await checkAlerts(environment);
    return Notifications.BackgroundNotificationTaskResult.NewData;
  } catch {
    return Notifications.BackgroundNotificationTaskResult.Failed;
  }
});

void Notifications.registerTaskAsync(ALERT_TASK).catch(() => {});

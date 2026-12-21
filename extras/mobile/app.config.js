const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A fork sets its own package and registers it in its own Firebase project.
const androidPackage = process.env.MC_ANDROID_PACKAGE || 'us.jenkinsdev.missioncontrol';

// The Firebase file never sits in the repo. Without it the app builds and has no notifications.
function googleServicesFile() {
  if (process.env.MC_GOOGLE_SERVICES) {
    return fs.existsSync(process.env.MC_GOOGLE_SERVICES) ? process.env.MC_GOOGLE_SERVICES : undefined;
  }
  const xdg = process.env.XDG_CONFIG_HOME;
  const configHome = xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), '.config');
  const file = path.join(configHome, 'mission-control', 'mobile', 'google-services.json');
  return fs.existsSync(file) ? file : undefined;
}

const googleServices = googleServicesFile();

module.exports = {
  expo: {
    name: 'Mission Control',
    slug: 'mission-control',
    version: '1.0.0',
    scheme: 'missioncontrol',
    orientation: 'default',
    icon: './assets/icon.png',
    userInterfaceStyle: 'dark',
    backgroundColor: '#0b0f21',
    android: {
      package: androidPackage,
      ...(googleServices ? { googleServicesFile: googleServices } : {}),
      allowBackup: false,
      adaptiveIcon: {
        backgroundColor: '#0a0b0f',
        foregroundImage: './assets/android-icon-foreground.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
    },
    plugins: [
      './plugins/with-dark-system-bars',
      'expo-font',
      'expo-secure-store',
      'expo-sqlite',
      [
        'expo-camera',
        {
          cameraPermission: 'Allow Mission Control to scan pairing codes.',
          microphonePermission: false,
          recordAudioAndroid: false,
        },
      ],
      [
        'expo-speech-recognition',
        {
          microphonePermission:
            'Allow Mission Control to use the microphone so you can speak messages to your agents.',
          speechRecognitionPermission: 'Allow Mission Control to turn your speech into message text.',
        },
      ],
      [
        'expo-notifications',
        {
          icon: './assets/android-icon-monochrome.png',
          color: '#0b0f21',
          enableBackgroundRemoteNotifications: true,
        },
      ],
    ],
  },
};

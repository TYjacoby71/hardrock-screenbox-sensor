// Store name, slug and bundle id come from src/config/brand.json so the
// undecided app name lives in one place.
const brand = require('./src/config/brand.json');

module.exports = {
  expo: {
    name: brand.appName,
    slug: brand.slug,
    version: '0.1.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    scheme: brand.slug,
    userInterfaceStyle: 'light',
    ios: {
      supportsTablet: true,
      bundleIdentifier: brand.bundleId,
      infoPlist: {
        NSBluetoothAlwaysUsageDescription:
          'Bluetooth is used to connect to the vibration sensor and read its measurements.',
        NSCameraUsageDescription: 'The camera is used to photograph machine nameplates.',
        NSPhotoLibraryUsageDescription: 'Photos are used to attach a nameplate picture to a machine.',
      },
    },
    android: {
      package: brand.bundleId,
      adaptiveIcon: {
        backgroundColor: '#E6F4FE',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
    },
    web: { favicon: './assets/favicon.png', bundler: 'metro', output: 'single' },
    plugins: [
      'expo-router',
      'expo-sqlite',
      'expo-sharing',
      [
        'expo-location',
        {
          locationWhenInUsePermission:
            'Your location is saved with each reading so the machine can be shown on a map. It stays on this phone.',
        },
      ],
      [
        'expo-image-picker',
        {
          photosPermission: 'Photos are used to attach a nameplate picture to a machine.',
          cameraPermission: 'The camera is used to photograph machine nameplates.',
        },
      ],
      [
        'react-native-ble-plx',
        {
          isBackgroundEnabled: false,
          neverForLocation: true,
          bluetoothAlwaysPermission:
            'Bluetooth is used to connect to the vibration sensor and read its measurements.',
        },
      ],
    ],
  },
};

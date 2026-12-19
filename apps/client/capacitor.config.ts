import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kingdombastion.td',
  appName: 'Kingdom Bastion TD',
  webDir: 'dist',
  backgroundColor: '#0f1419',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    backgroundColor: '#0f1419',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0f1419',
      overlaysWebView: true,
    },
    ScreenOrientation: {
      defaultOrientation: 'landscape',
    },
  },
};

export default config;

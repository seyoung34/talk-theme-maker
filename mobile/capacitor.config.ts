import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'shop.talktheme.app', appName: 'TalkTheme', webDir: 'www',
  loggingBehavior: 'none', // Bridge messages include private OAuth URLs.
  server: { url: 'https://talktheme.shop', androidScheme: 'https', errorPath: 'offline.html' },
  android: { appendUserAgent: 'TalkThemeAndroid/1', allowMixedContent: false, webContentsDebuggingEnabled: false },
  plugins: { SplashScreen: { launchShowDuration: 0, backgroundColor: '#F7F7F5' } },
};
export default config;

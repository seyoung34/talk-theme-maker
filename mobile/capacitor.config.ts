import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'shop.talktheme.app', appName: 'TalkTheme', webDir: 'www',
  loggingBehavior: 'none', // Bridge messages include private OAuth URLs.
  server: { url: 'https://talktheme.shop', androidScheme: 'https', errorPath: 'offline.html' },
  android: { appendUserAgent: 'TalkThemeAndroid/1', allowMixedContent: false, webContentsDebuggingEnabled: false, backgroundColor: '#F5F6F7' },
  plugins: {
    // 웹이 준비되면 AppChannelProvider가 hide()를 부른다. 신호가 없으면 2.5초 뒤 스스로 걷힌다.
    SplashScreen: { launchAutoHide: true, launchShowDuration: 2500, launchFadeOutDuration: 200, backgroundColor: '#F5F6F7' },
    // 앱 화면은 항상 밝으므로 기기 다크 모드와 무관하게 어두운 시스템 바 아이콘을 쓴다.
    SystemBars: { style: 'LIGHT' },
  },
};
export default config;

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.quantbias.cockpit',
  appName: 'Quant Bias Cockpit',
  webDir: 'dist',
  server: {
    androidScheme: 'http',
    cleartext: true,
  },
  plugins: {
    CapacitorHttp: {
      // Routes HTTP requests through native Android OkHttp, bypassing WebView CORS limits
      enabled: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#090C10',
      overlaysWebView: false,
    },
  },
};

export default config;

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'net.maiterial.app',
  appName: 'Maiterial Net',
  webDir: 'dist',
  server: {
    // Use http scheme so LAN self-hosted backends (e.g. http://192.168.x.x:3001) work alongside HTTPS servers
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#0F1419',
  },
};

export default config;

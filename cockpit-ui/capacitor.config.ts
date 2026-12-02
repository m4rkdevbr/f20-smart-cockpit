import type { CapacitorConfig } from '@capacitor/cli'

// App Android (Galaxy Tab A9 e afins): o mesmo build da UI empacotado como app nativo.
const config: CapacitorConfig = {
  appId: 'app.f20cockpit',
  appName: 'F20 Cockpit',
  webDir: 'dist',
  android: {
    // a UI roda em https://localhost; permite falar com o daemon OBD da rede local via ws:// (sem TLS)
    allowMixedContent: true,
    backgroundColor: '#04060b',
  },
  // domínio próprio dentro do app: o player do YouTube exige uma origem válida (com "localhost" ele recusa)
  server: { androidScheme: 'https', hostname: 'f20cockpit.app' },
}

export default config

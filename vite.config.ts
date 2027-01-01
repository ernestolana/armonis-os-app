import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function disableHmrClientWebSocket(): Plugin {
  let hmrDisabled = false;
  return {
    name: 'armonia-disable-hmr-client-ws',
    apply: 'serve',
    configResolved(config) {
      hmrDisabled = config.server.hmr === false || config.server.ws === false;
    },
    transform(code, id) {
      if (!hmrDisabled) return null;
      const normalizedId = id.replace(/\\/g, '/');
      if (!normalizedId.endsWith('/vite/dist/client/client.mjs')) return null;

      let patched = code.replace(
        'transport.connect(createHMRHandler(handleMessage));',
        '/* HMR disabled: skipped Vite WebSocket connect */'
      );
      patched = patched.replace('await wsTransport.disconnect();', '/* HMR disabled */');
      patched = patched.replace('wsTransport.send(data);', '/* HMR disabled */');
      return { code: patched, map: null };
    },
  };
}

export default defineConfig({
  plugins: [react(), disableHmrClientWebSocket()],
  server: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
    hmr: false,
    ws: false,
  },
});

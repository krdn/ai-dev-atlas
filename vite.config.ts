import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 저장소 루트뿐 아니라 GitHub Pages 등 임의 하위 경로(/ai-dev-atlas/)에서도 동작하도록 상대 경로 사용
export default defineConfig({
  base: './',
  define: {
    __STANDALONE_BUILD__: 'false',
  },
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three-vendor';
          }
          return undefined;
        },
      },
    },
  },
});

import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

const VIRTUAL_MODELS_ID = 'virtual:models-manifest';
const RESOLVED_VIRTUAL_MODELS_ID = '\0' + VIRTUAL_MODELS_ID;

/**
 * Quét tự động danh sách file `.glb` có trong `client/public/models/` khi dev/build.
 * - Khi thư mục chưa có file `.glb`, trả về mảng rỗng để trình duyệt không gửi request 404 đỏ console.
 * - Ngay khi người dùng chép file `.glb` vào `client/public/models/`, game tự nhận diện và tải ngay.
 */
export function modelsManifestPlugin(): Plugin {
  const modelsDir = path.resolve(__dirname, 'public/models');
  const texturesDir = path.resolve(__dirname, 'public/textures');

  const scanDirByExt = (dir: string, exts: string[]): string[] => {
    try {
      if (!fs.existsSync(dir)) return [];
      return fs
        .readdirSync(dir)
        .filter((name) => {
          const lower = name.toLowerCase();
          return exts.some((ext) => lower.endsWith(ext));
        })
        .sort();
    } catch {
      return [];
    }
  };

  return {
    name: 'co-ty-phu-models-manifest',
    resolveId(id) {
      if (id === VIRTUAL_MODELS_ID) return RESOLVED_VIRTUAL_MODELS_ID;
      return null;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_MODELS_ID) {
        const glbFiles = scanDirByExt(modelsDir, ['.glb']);
        const texFiles = scanDirByExt(texturesDir, ['.hdr', '.jpg', '.jpeg', '.png', '.webp']);
        return [
          `export const AVAILABLE_GLB_FILES = ${JSON.stringify(glbFiles)};`,
          `export const AVAILABLE_TEXTURE_FILES = ${JSON.stringify(texFiles)};`,
        ].join('\n');
      }
      return null;
    },
    configureServer(server) {
      for (const dir of [modelsDir, texturesDir]) {
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        server.watcher.add(dir);
      }
      const invalidate = (changedPath: string) => {
        const lower = changedPath.toLowerCase();
        if (
          !lower.endsWith('.glb') &&
          !lower.endsWith('.hdr') &&
          !lower.endsWith('.jpg') &&
          !lower.endsWith('.png') &&
          !lower.endsWith('.webp')
        ) {
          return;
        }
        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_MODELS_ID);
        if (mod) {
          server.moduleGraph.invalidateModule(mod);
          server.ws.send({ type: 'full-reload' });
        }
      };
      server.watcher.on('add', invalidate);
      server.watcher.on('unlink', invalidate);
    },
  };
}

export default defineConfig({
  base: '/co-ty-phu/',
  plugins: [react(), modelsManifestPlugin()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, '../shared'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    fs: {
      allow: ['..'],
    },
  },
});

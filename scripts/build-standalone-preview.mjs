#!/usr/bin/env node
/**
 * 별도 서버·네트워크 없이 브라우저에서 file:// 로 바로 열 수 있는
 * 단일 자체완결 HTML 미리보기(CSS + JS + 데이터 인라인) 생성기.
 * 빌드 산출물은 Git에 커밋하지 않고 --out 경로(기본 .local/ai-dev-atlas-preview.html)에 기록한다.
 * 오프라인 단일 HTML에서는 three.js를 경량 스텁으로 치환해 경량 크기를 유지하고
 * 무의존성 2.5D 3D 투영 캔버스 엔진으로 동일 기능을 제공한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function parseOutPath() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--out');
  if (idx !== -1) {
    if (!args[idx + 1] || args[idx + 1].startsWith('--')) {
      throw new Error('--out 옵션 뒤에 출력 파일 경로를 지정해야 합니다.');
    }
    return path.resolve(args[idx + 1]);
  }
  return path.join(repoRoot, '.local', 'ai-dev-atlas-preview.html');
}

/** 오프라인 단일 HTML 경량화를 위해 three 및 WebGL 전용 렌더러 모듈을 경량 스텁으로 치환한다. */
const standaloneThreeStubPlugin = {
  name: 'standalone-three-stub',
  setup(build) {
    build.onResolve({ filter: /^three($|\/)/ }, (args) => ({
      path: args.path,
      namespace: 'three-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'three-stub' }, () => ({
      contents: 'export default {};',
      loader: 'js',
    }));
    build.onResolve({ filter: /ThreeOntologyCanvas$/ }, (args) => ({
      path: args.path,
      namespace: 'three-canvas-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'three-canvas-stub' }, () => ({
      contents: 'export default function ThreeOntologyCanvasStub() { return null; }',
      loader: 'js',
    }));
  },
};

async function main() {
  const outPath = parseOutPath();
  const result = await esbuild.build({
    entryPoints: [path.join(repoRoot, 'src/main.tsx')],
    bundle: true,
    minify: true,
    charset: 'utf8',
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    jsx: 'automatic',
    define: {
      'process.env.NODE_ENV': '"production"',
      __STANDALONE_BUILD__: 'true',
    },
    plugins: [standaloneThreeStubPlugin],
    write: false,
    outdir: 'out',
  });

  const jsFile = result.outputFiles.find((f) => f.path.endsWith('.js'));
  const cssFile = result.outputFiles.find((f) => f.path.endsWith('.css'));
  if (!jsFile || !cssFile) {
    throw new Error('단일 HTML 생성에 필요한 JS/CSS 번들을 찾을 수 없습니다.');
  }

  const safeJs = jsFile.text
    .replace(/<\/script>/gi, '<\\/script>')
    .replace(/<!--/g, '<\\!--');
  const safeCss = cssFile.text.replace(/<\/style>/gi, '<\\/style>');

  const html = `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta
      name="description"
      content="AI로 소프트웨어를 시작·조사·설계·개발·테스트·배포·운영하는 전체 기술 지형을 목표·선행 지식·실패 원인·검증 증거로 연결한 한국어 인터랙티브 학습 지도"
    />
    <link
      rel="icon"
      type="image/svg+xml"
      href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230f172a'/%3E%3Cpath d='M14 44L32 18l18 26' stroke='%2338bdf8' stroke-width='6' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3Ccircle cx='32' cy='18' r='6' fill='%23f8fafc'/%3E%3Ccircle cx='14' cy='44' r='5' fill='%2338bdf8'/%3E%3Ccircle cx='50' cy='44' r='5' fill='%23818cf8'/%3E%3C/svg%3E"
    />
    <title>AI Dev Atlas — AI 소프트웨어 개발 환승 학습 지도</title>
    <style>${safeCss}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${safeJs}</script>
  </body>
</html>
`;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(
    JSON.stringify({
      ok: true,
      outPath,
      bytes: Buffer.byteLength(html, 'utf8'),
    }),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

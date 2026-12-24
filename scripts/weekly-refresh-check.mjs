#!/usr/bin/env node
/**
 * 주간 공식 출처 대조 점검 CLI (공개 데이터 무변경·검증 전용).
 * 실제 공개 데이터에 시험값을 섞지 않고 --fixture 예시 JSON으로
 * changed / unchanged / invalid_source / fetch_failed(누락 포함)를 Fail-Closed 검증한다.
 */
import fs from 'node:fs';
import path from 'node:path';

const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function isValidHttpsUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    if (IPV4_PATTERN.test(host) || host.includes(':')) return false;
    return host.includes('.');
  } catch {
    return false;
  }
}

function main() {
  const args = process.argv.slice(2);
  const fixtureIdx = args.indexOf('--fixture');
  if (fixtureIdx === -1 || !args[fixtureIdx + 1]) {
    console.error('사용법: node scripts/weekly-refresh-check.mjs --fixture <fixture.json>');
    process.exit(1);
  }
  const fixturePath = path.resolve(args[fixtureIdx + 1]);
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

  const sourceMap = new Map(fixture.currentSources.map((s) => [s.id, s]));
  const probesById = new Map();
  const summary = { changed: 0, unchanged: 0, invalid_source: 0, fetch_failed: 0 };

  for (const probe of fixture.probes) {
    if (!sourceMap.has(probe.sourceId)) {
      summary.invalid_source += 1;
      continue;
    }
    const list = probesById.get(probe.sourceId) ?? [];
    list.push(probe);
    probesById.set(probe.sourceId, list);
  }

  for (const source of fixture.currentSources) {
    const list = probesById.get(source.id) ?? [];
    if (list.length === 0) {
      summary.fetch_failed += 1;
      continue;
    }
    if (list.length > 1) {
      summary.invalid_source += 1;
      continue;
    }
    const probe = list[0];
    if (!isValidHttpsUrl(probe.url) || probe.url !== source.url) {
      summary.invalid_source += 1;
      continue;
    }
    const validHttp = probe.httpStatus === undefined || (probe.httpStatus >= 200 && probe.httpStatus < 300);
    if (!probe.ok || !validHttp || !probe.fingerprint) {
      summary.fetch_failed += 1;
      continue;
    }
    const prevFp = fixture.previousFingerprints?.[source.id];
    if (!prevFp) {
      summary.invalid_source += 1;
    } else if (prevFp === probe.fingerprint) {
      summary.unchanged += 1;
    } else {
      summary.changed += 1;
    }
  }

  const preserveExistingData = summary.invalid_source > 0 || summary.fetch_failed > 0 || summary.changed === 0;
  console.log(
    JSON.stringify(
      {
        fixture: path.basename(fixturePath),
        checkedAt: fixture.checkedAt,
        summary,
        preserveExistingData,
        canCreateDraftPr: !preserveExistingData && summary.changed > 0,
      },
      null,
      2,
    ),
  );
}

main();

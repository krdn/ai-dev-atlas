/**
 * 주간 갱신기 네트워크·IP CIDR·고정 DNS·스트림 상한 보안 가드 모듈.
 * - DNS 재해석 TOCTOU(DNS rebinding) 방지를 위해 단일 DNS 조회 결과를 수치 CIDR로 전수 검증한 뒤
 *   Node 내장 https.request의 pinned lookup + TLS SNI/인증서 검증 + 소켓 remoteAddress 재검증으로 직접 연결한다.
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_BYTES = 512 * 1024;
export const DEFAULT_MAX_REDIRECTS = 5;
export const DEFAULT_CONCURRENCY = 8;

const IPV4_DECIMAL_PATTERN = /^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/;
const ALL_ONES_128 = (1n << 128n) - 1n;

function parseIpv4ToUint32(rawIp) {
  if (typeof rawIp !== 'string' || !IPV4_DECIMAL_PATTERN.test(rawIp)) return null;
  const parts = rawIp.split('.').map(Number);
  if (parts.some((n) => n < 0 || n > 255)) return null;
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

function parseIpv6ToBigInt(rawIp) {
  if (typeof rawIp !== 'string' || rawIp.includes('%') || net.isIP(rawIp) !== 6) {
    return null;
  }
  let normalized = rawIp.toLowerCase();

  // 내장 IPv4 점 표기(예: ::ffff:127.0.0.1, 64:ff9b::169.254.169.254)를 16비트 2그룹으로 정규화
  if (normalized.includes('.')) {
    const lastColon = normalized.lastIndexOf(':');
    if (lastColon === -1) return null;
    const v4 = parseIpv4ToUint32(normalized.slice(lastColon + 1));
    if (v4 === null) return null;
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  let groups;
  if (normalized.includes('::')) {
    const parts = normalized.split('::');
    if (parts.length !== 2) return null;
    const left = parts[0] ? parts[0].split(':') : [];
    const right = parts[1] ? parts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array(missing).fill('0'), ...right];
  } else {
    groups = normalized.split(':');
  }

  if (groups.length !== 8) return null;
  let value = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    value = (value << 16n) | BigInt(Number.parseInt(g, 16));
  }
  return value;
}

function makeIpv4Cidr(cidr) {
  const [addr, prefixRaw] = cidr.split('/');
  const prefix = Number(prefixRaw);
  const base = parseIpv4ToUint32(addr);
  if (base === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error(`유효하지 않은 IPv4 CIDR 정의: ${cidr}`);
  }
  const mask = prefix === 0 ? 0 : ((0xffffffff << (32 - prefix)) >>> 0);
  return { network: (base & mask) >>> 0, mask };
}

function makeIpv6Cidr(cidr) {
  const [addr, prefixRaw] = cidr.split('/');
  const prefix = Number(prefixRaw);
  const base = parseIpv6ToBigInt(addr);
  if (base === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 128) {
    throw new Error(`유효하지 않은 IPv6 CIDR 정의: ${cidr}`);
  }
  const mask = prefix === 0 ? 0n : (ALL_ONES_128 << BigInt(128 - prefix)) & ALL_ONES_128;
  return { network: base & mask, mask };
}

const IPV4_SPECIAL_CIDRS = [
  '0.0.0.0/8', // This network (RFC 1122)
  '10.0.0.0/8', // Private-Use (RFC 1918)
  '100.64.0.0/10', // Shared CGNAT (RFC 6598)
  '127.0.0.0/8', // Loopback (RFC 1122)
  '169.254.0.0/16', // Link-Local / Cloud Metadata (RFC 3927)
  '172.16.0.0/12', // Private-Use (RFC 1918)
  '192.0.0.0/24', // IETF Protocol Assignments (RFC 6890)
  '192.0.2.0/24', // TEST-NET-1 (RFC 5737)
  '192.88.99.0/24', // 6to4 Relay Anycast (RFC 7526)
  '192.168.0.0/16', // Private-Use (RFC 1918)
  '198.18.0.0/15', // Benchmarking (RFC 2544)
  '198.51.100.0/24', // TEST-NET-2 (RFC 5737)
  '203.0.113.0/24', // TEST-NET-3 (RFC 5737)
  '224.0.0.0/4', // Multicast (RFC 5771)
  '240.0.0.0/4', // Reserved + Limited Broadcast (RFC 1112)
].map(makeIpv4Cidr);

const IPV6_MAPPED_V4_CIDR = makeIpv6Cidr('::ffff:0:0/96');
const IPV6_COMPAT_V4_CIDR = makeIpv6Cidr('::/96');
const IPV6_SIIT_V4_CIDR = makeIpv6Cidr('::ffff:0:0:0/96');

const IPV6_SPECIAL_CIDRS = [
  '::/128', // Unspecified
  '::1/128', // Loopback
  '::/96', // Deprecated IPv4-compatible
  '::ffff:0:0/96', // IPv4-mapped IPv6
  '::ffff:0:0:0/96', // SIIT IPv4-translated
  '64:ff9b::/96', // NAT64 Well-Known (RFC 6052)
  '64:ff9b:1::/48', // NAT64 Local-Use (RFC 8215)
  '100::/64', // Discard-Only (RFC 6666)
  '2001::/32', // Teredo (RFC 4380)
  '2001:2::/48', // Benchmarking (RFC 5180)
  '2001:db8::/32', // Documentation (RFC 3849)
  '2002::/16', // 6to4 (RFC 3056)
  '3fff::/20', // Documentation (RFC 9637)
  '5f00::/16', // SRv6 SIDs (RFC 9602)
  'fc00::/7', // Unique-Local ULA (RFC 4193)
  'fe80::/10', // Link-Local Unicast (RFC 4291)
  'fec0::/10', // Deprecated Site-Local (RFC 3879)
  'ff00::/8', // Multicast (RFC 4291)
].map(makeIpv6Cidr);

function isPrivateOrSpecialIpv4Uint32(v4) {
  return IPV4_SPECIAL_CIDRS.some(({ network, mask }) => ((v4 & mask) >>> 0) === network);
}

function inIpv6Cidr(v6, cidr) {
  return (v6 & cidr.mask) === cidr.network;
}

/**
 * 수치(IPv4 32-bit unsigned, IPv6 128-bit BigInt) CIDR 판정으로 사설/특수/전환/예약 IP를 모두 차단한다.
 * 파싱 불가능한 문자열이나 인터페이스 영역(%zone) 포함 주소는 Fail-Closed(true)로 차단한다.
 */
export function isPrivateOrSpecialIp(ip) {
  if (typeof ip !== 'string' || ip.length === 0 || ip.includes('%')) return true;

  const family = net.isIP(ip);
  if (family === 4) {
    const v4 = parseIpv4ToUint32(ip);
    return v4 === null ? true : isPrivateOrSpecialIpv4Uint32(v4);
  }
  if (family === 6) {
    const v6 = parseIpv6ToBigInt(ip);
    if (v6 === null) return true;
    if (
      inIpv6Cidr(v6, IPV6_MAPPED_V4_CIDR) ||
      inIpv6Cidr(v6, IPV6_COMPAT_V4_CIDR) ||
      inIpv6Cidr(v6, IPV6_SIIT_V4_CIDR)
    ) {
      const embeddedV4 = Number(v6 & 0xffffffffn) >>> 0;
      if (isPrivateOrSpecialIpv4Uint32(embeddedV4)) return true;
    }
    return IPV6_SPECIAL_CIDRS.some((cidr) => inIpv6Cidr(v6, cidr));
  }
  return true;
}

function canonicalIpKey(ip) {
  const family = net.isIP(ip);
  if (family === 4) {
    const v4 = parseIpv4ToUint32(ip);
    return v4 === null ? null : `v4:${v4}`;
  }
  if (family === 6) {
    const v6 = parseIpv6ToBigInt(ip);
    return v6 === null ? null : `v6:${v6.toString(16)}`;
  }
  return null;
}

/** URL 객체가 표준 HTTPS(기본 포트 443/생략, 자격증명 없음)인지 확인한다. */
function isStandardHttpsUrlObject(parsed) {
  return (
    parsed instanceof URL &&
    parsed.protocol === 'https:' &&
    (parsed.port === '' || parsed.port === '443') &&
    !parsed.username &&
    !parsed.password
  );
}

/**
 * 비동기 작업에 남은 시간 예산을 강제하고 완료·오류 어느 경로에서도 finally로 타이머를 해제한다.
 */
async function withTimeoutBudget(taskFn, budgetMs, timeoutMessage) {
  if (!Number.isFinite(budgetMs) || budgetMs <= 0) {
    throw new Error(timeoutMessage);
  }
  let timer = null;
  try {
    return await Promise.race([
      Promise.resolve().then(taskFn),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(timeoutMessage));
        }, budgetMs);
      }),
    ]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

/**
 * 호스트명의 모든 DNS 응답을 1회 해석해 사설/특수 IP가 1개라도 섞여 있으면 즉시 차단하고,
 * 검증을 통과한 공인 IP 목록(IPv4 우선 정렬)을 반환한다.
 * timeoutMs가 지정되면 DNS 조회 단계까지 시간 예산을 강제한다.
 */
export async function assertPublicDns(
  hostname,
  { lookupFn = dns.lookup, timeoutMs, totalTimeoutMs, isBlockedIpFn = isPrivateOrSpecialIp } = {},
) {
  const displayTimeoutMs = totalTimeoutMs ?? timeoutMs;
  const records =
    timeoutMs !== undefined
      ? await withTimeoutBudget(
          () => lookupFn(hostname, { all: true }),
          timeoutMs,
          `DNS 조회 시간 초과(${hostname}, ${displayTimeoutMs}ms)`,
        )
      : await lookupFn(hostname, { all: true });
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`DNS 조회 결과 없음(${hostname})`);
  }
  const normalized = [];
  for (const rec of records) {
    const address = rec && typeof rec === 'object' ? rec.address : undefined;
    if (typeof address !== 'string' || isBlockedIpFn(address)) {
      throw new Error(`사설/특수 IP 차단(${hostname} -> ${String(address ?? 'invalid')})`);
    }
    const family = rec.family === 4 || rec.family === 6 ? rec.family : net.isIP(address);
    if (family !== 4 && family !== 6) {
      throw new Error(`알 수 없는 IP 패밀리 차단(${hostname} -> ${address})`);
    }
    normalized.push({ address, family });
  }
  // IPv6 블랙홀 환경에서의 타임아웃 방지를 위해 검증된 IPv4 레코드를 우선 배치
  normalized.sort((a, b) => (a.family === b.family ? 0 : a.family === 4 ? -1 : 1));
  return normalized;
}

/**
 * https.request에 주입되는 고정(pinned) lookup 함수.
 * 2차 DNS 조회를 절대 수행하지 않고 사전 검증된 공인 IP만 반환해 DNS rebinding TOCTOU를 제거한다.
 */
export function createPinnedLookup(expectedHostname, pinnedRecords) {
  if (!Array.isArray(pinnedRecords) || pinnedRecords.length === 0) {
    throw new Error(`고정 DNS 레코드가 비어 있습니다(${expectedHostname})`);
  }
  const primary = pinnedRecords[0];
  return function pinnedLookup(lookupHost, options, callback) {
    const cb = typeof options === 'function' ? options : callback;
    const opts = typeof options === 'object' && options !== null ? options : {};
    if (String(lookupHost).toLowerCase() !== String(expectedHostname).toLowerCase()) {
      cb(new Error(`고정 DNS 호스트 불일치 차단(${lookupHost} !== ${expectedHostname})`));
      return;
    }
    if (opts.all) {
      cb(
        null,
        pinnedRecords.map((r) => ({ address: r.address, family: r.family })),
      );
    } else {
      cb(null, primary.address, primary.family);
    }
  };
}

/**
 * 응답 스트림을 최대 maxBytes까지만 읽고, 1바이트라도 초과 데이터가 존재하면 절단 후 즉시 스트림을 중단한다.
 */
export async function readBodyCapped(input, maxBytes = DEFAULT_MAX_BYTES, opts = {}) {
  if (!input) return { text: '', truncated: false, byteLength: 0 };

  const webStream =
    typeof input.getReader === 'function'
      ? input
      : input.body && typeof input.body.getReader === 'function'
        ? input.body
        : null;

  if (webStream) {
    const reader = webStream.getReader();
    const chunks = [];
    let total = 0;
    let truncated = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
        if (buf.length === 0) continue;
        if (total + buf.length > maxBytes) {
          const remaining = maxBytes - total;
          if (remaining > 0) {
            chunks.push(buf.subarray(0, remaining));
            total += remaining;
          }
          truncated = true;
          try {
            await reader.cancel();
          } catch {
            // ignore cancel error
          }
          break;
        }
        chunks.push(buf);
        total += buf.length;
      }
    } finally {
      reader.releaseLock();
    }
    return { text: Buffer.concat(chunks).toString('utf8'), truncated, byteLength: total };
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let truncated = false;
    let settled = false;

    const noopError = () => {};
    const cleanup = () => {
      input.off('data', onData);
      input.off('end', onEnd);
      input.off('aborted', onAborted);
      input.off('close', onClose);
      input.on('error', noopError);
      input.off('error', onError);
    };

    const finishOk = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ text: Buffer.concat(chunks).toString('utf8'), truncated, byteLength: total });
    };

    const finishErr = (err) => {
      if (settled) return;
      if (truncated) {
        finishOk();
        return;
      }
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const onData = (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      if (buf.length === 0) return;
      if (total + buf.length > maxBytes) {
        const remaining = maxBytes - total;
        if (remaining > 0) {
          chunks.push(buf.subarray(0, remaining));
          total += remaining;
        }
        truncated = true;
        input.on('error', () => {
          // 상한 도달로 의도적으로 destroy한 이후 발생하는 비동기 스트림 에러 무시
        });
        if (typeof opts.onTruncate === 'function') {
          try {
            opts.onTruncate();
          } catch {
            // ignore
          }
        }
        try {
          input.destroy();
        } catch {
          // ignore
        }
        finishOk();
        return;
      }
      chunks.push(buf);
      total += buf.length;
    };

    const onEnd = () => finishOk();
    const onError = (err) => finishErr(err);
    const onAborted = () =>
      finishErr(new Error('응답 본문 수신 중 연결이 비정상 중단되었습니다(aborted).'));
    const onClose = () => {
      if (settled) return;
      if ('complete' in input && input.complete === false && !truncated) {
        finishErr(new Error('응답 본문 수신 완료 전 소켓이 조기 종료되었습니다.'));
        return;
      }
      if (!input.readableEnded && !truncated) {
        finishErr(new Error('응답 스트림이 완료(end) 전에 종료되었습니다.'));
        return;
      }
      finishOk();
    };

    input.on('data', onData);
    input.once('end', onEnd);
    input.once('error', onError);
    input.once('aborted', onAborted);
    input.once('close', onClose);
  });
}

function createDecodedBodyStream(res, isIntentionallyClosed = () => false) {
  const rawEnc = res.headers?.['content-encoding'];
  const encoding = (Array.isArray(rawEnc) ? rawEnc[0] : rawEnc || '').trim().toLowerCase();
  let decoder = null;
  if (encoding === 'br') decoder = zlib.createBrotliDecompress();
  else if (encoding === 'gzip' || encoding === 'x-gzip') decoder = zlib.createGunzip();
  else if (encoding === 'deflate') decoder = zlib.createInflate();

  if (!decoder) return res;

  res.on('error', (err) => {
    if (isIntentionallyClosed()) return;
    decoder.destroy(err);
  });
  res.on('aborted', () => {
    if (isIntentionallyClosed()) return;
    decoder.destroy(new Error('압축 응답 수신 중 연결이 중단되었습니다(aborted).'));
  });
  res.on('close', () => {
    if (isIntentionallyClosed()) return;
    if ('complete' in res && res.complete === false && !decoder.readableEnded) {
      decoder.destroy(new Error('압축 응답 수신 완료 전 소켓이 종료되었습니다.'));
    }
  });
  res.pipe(decoder);
  return decoder;
}

export function requestHttpsPinned(
  targetUrl,
  verifiedRecords,
  {
    timeoutMs,
    totalTimeoutMs,
    requestFn = https.request,
    isBlockedIpFn = isPrivateOrSpecialIp,
    tlsCa,
    connectPort,
  },
) {
  if (!isStandardHttpsUrlObject(targetUrl)) {
    return Promise.reject(
      new Error(`비표준 HTTPS 프로토콜 또는 포트 차단(${String(targetUrl)})`),
    );
  }
  const displayTimeoutMs = totalTimeoutMs ?? timeoutMs;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return Promise.reject(new Error(`요청 시간 초과(${displayTimeoutMs}ms)`));
  }
  const targetConnectPort = connectPort ?? 443;
  const allowedKeys = new Set(verifiedRecords.map((r) => canonicalIpKey(r.address)).filter(Boolean));
  return new Promise((resolve, reject) => {
    let settled = false;
    let activeRes = null;
    let intentionallyClosed = false;
    const markIntentionallyClosed = () => {
      intentionallyClosed = true;
    };

    const req = requestFn(
      {
        protocol: 'https:',
        hostname: targetUrl.hostname,
        port: targetConnectPort,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method: 'GET',
        servername: targetUrl.hostname,
        rejectUnauthorized: true,
        ...(tlsCa !== undefined ? { ca: tlsCa } : {}),
        agent: false,
        autoSelectFamily: false,
        family: verifiedRecords[0].family,
        lookup: createPinnedLookup(targetUrl.hostname, verifiedRecords),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AI-Dev-Atlas-SourceCheck/1.0)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': '*',
          'Accept-Encoding': 'br, gzip',
          Connection: 'close',
        },
      },
      (res) => {
        if (settled) {
          clearTimeout(timer);
          res.destroy();
          return;
        }
        settled = true;
        activeRes = res;
        resolve({
          req,
          res,
          timer,
          markIntentionallyClosed,
          isIntentionallyClosed: () => intentionallyClosed,
        });
      },
    );

    const timer = setTimeout(() => {
      if (!intentionallyClosed) {
        req.destroy(new Error(`요청 시간 초과(${displayTimeoutMs}ms)`));
      }
    }, timeoutMs);

    req.on('socket', (socket) => {
      const verifySocketIp = () => {
        const remoteIp = socket.remoteAddress;
        const key = remoteIp ? canonicalIpKey(remoteIp) : null;
        if (!remoteIp || isBlockedIpFn(remoteIp) || !key || !allowedKeys.has(key)) {
          req.destroy(
            new Error(`소켓 원격 IP 재검증 차단(${targetUrl.hostname} -> ${remoteIp ?? 'unknown'})`),
          );
        }
      };
      if (socket.remoteAddress) verifySocketIp();
      socket.once('connect', verifySocketIp);
      socket.once('secureConnect', verifySocketIp);
    });

    // 헤더 수신 이후 본문 스트리밍 도중 발생하는 타임아웃/소켓 에러도 미처리 예외 없이 res로 안전 전달
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
        return;
      }
      if (!intentionallyClosed && activeRes && !activeRes.destroyed) {
        activeRes.destroy(err);
      }
    });

    req.end();
  });
}

export async function fetchRegisteredSource(
  source,
  { isValidOfficialHttpsUrl, isAllowedRedirectUrl, extractSemanticDocumentText },
  opts = {},
) {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = opts.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const lookupFn = opts.lookupFn ?? dns.lookup;
  const requestFn = opts.requestFn ?? https.request;
  const isBlockedIpFn = opts.isBlockedIpFn ?? isPrivateOrSpecialIp;
  const tlsCa = opts.tlsCa;
  const connectPort = opts.connectPort;
  const deadline = Date.now() + timeoutMs;
  const getRemainingMs = () => deadline - Date.now();
  const checkRedirect =
    typeof isAllowedRedirectUrl === 'function'
      ? (candidate) => isAllowedRedirectUrl(source, candidate)
      : (candidate) => isValidOfficialHttpsUrl(candidate);

  const redirectChain = [];
  let currentUrl = source.url;

  let initialParsed = null;
  try {
    initialParsed = new URL(currentUrl);
  } catch {
    initialParsed = null;
  }

  if (
    !initialParsed ||
    !isStandardHttpsUrlObject(initialParsed) ||
    !isValidOfficialHttpsUrl(currentUrl)
  ) {
    return {
      sourceId: source.id,
      url: source.url,
      ok: false,
      error: '등록 URL이 공식 HTTPS 기준(기본 443 포트 포함)에 맞지 않습니다.',
    };
  }

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const parsed = new URL(currentUrl);
    let verifiedRecords;
    try {
      verifiedRecords = await assertPublicDns(parsed.hostname, {
        lookupFn,
        timeoutMs: getRemainingMs(),
        totalTimeoutMs: timeoutMs,
        isBlockedIpFn,
      });
    } catch (err) {
      return {
        sourceId: source.id,
        url: source.url,
        ok: false,
        finalUrl: currentUrl,
        redirectChain,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    let conn;
    try {
      conn = await requestHttpsPinned(parsed, verifiedRecords, {
        timeoutMs: getRemainingMs(),
        totalTimeoutMs: timeoutMs,
        requestFn,
        isBlockedIpFn,
        tlsCa,
        connectPort,
      });
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? err.code : undefined;
      const msg = err instanceof Error ? err.message : String(err);
      return {
        sourceId: source.id,
        url: source.url,
        ok: false,
        finalUrl: currentUrl,
        redirectChain,
        error: code && !msg.includes(String(code)) ? `${msg} (${code})` : msg,
      };
    }

    const { req, res, timer, markIntentionallyClosed, isIntentionallyClosed } = conn;
    const status = res.statusCode ?? 0;

    try {
      if (status >= 300 && status < 400) {
        const rawLoc = res.headers?.location;
        const loc = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc;
        markIntentionallyClosed();
        res.destroy();

        if (!loc) {
          return {
            sourceId: source.id,
            url: source.url,
            ok: false,
            httpStatus: status,
            finalUrl: currentUrl,
            redirectChain,
            error: `리다이렉트 Location 헤더 누락(HTTP ${status})`,
          };
        }
        if (hop === maxRedirects) {
          return {
            sourceId: source.id,
            url: source.url,
            ok: false,
            httpStatus: status,
            finalUrl: currentUrl,
            redirectChain,
            error: `최대 리다이렉트 횟수(${maxRedirects}) 초과`,
          };
        }
        let nextParsed;
        try {
          nextParsed = new URL(loc, currentUrl);
        } catch {
          return {
            sourceId: source.id,
            url: source.url,
            ok: false,
            httpStatus: status,
            finalUrl: loc,
            redirectChain,
            error: `잘못된 리다이렉트 URL(${loc})`,
          };
        }
        const nextUrl = nextParsed.toString();
        redirectChain.push(nextUrl);
        if (!isStandardHttpsUrlObject(nextParsed) || !checkRedirect(nextUrl)) {
          return {
            sourceId: source.id,
            url: source.url,
            ok: false,
            httpStatus: status,
            finalUrl: nextUrl,
            redirectChain,
            error: `허용되지 않는 리다이렉트 도메인/포트 경계 차단(${nextUrl})`,
          };
        }
        currentUrl = nextUrl;
        continue;
      }

      if (status < 200 || status >= 300) {
        markIntentionallyClosed();
        res.destroy();
        return {
          sourceId: source.id,
          url: source.url,
          ok: false,
          httpStatus: status,
          finalUrl: currentUrl,
          redirectChain,
          error: `HTTP ${status}`,
        };
      }

      const decodedStream = createDecodedBodyStream(res, isIntentionallyClosed);
      const { text: rawBody, truncated: bodyTruncated } = await readBodyCapped(
        decodedStream,
        maxBytes,
        {
          onTruncate: () => {
            markIntentionallyClosed();
            if (decodedStream !== res) {
              try {
                res.unpipe(decodedStream);
              } catch {
                // ignore
              }
              decodedStream.on('error', () => {});
            }
            res.on('error', () => {});
            res.destroy();
            req.destroy();
          },
        },
      );

      // 외부 문서 본문은 지시문이 아닌 순수 텍스트 데이터로만 해시 계산
      const { title, normalizedText, textTruncated = false } = extractSemanticDocumentText(rawBody);
      const fingerprint =
        'sha256:' + crypto.createHash('sha256').update(normalizedText, 'utf8').digest('hex');
      const truncated = Boolean(bodyTruncated || textTruncated);

      return {
        sourceId: source.id,
        url: source.url,
        ok: true,
        httpStatus: status,
        finalUrl: currentUrl,
        redirectChain,
        title,
        fingerprint,
        bodyTruncated: Boolean(bodyTruncated),
        textTruncated: Boolean(textTruncated),
        truncated,
      };
    } catch (err) {
      markIntentionallyClosed();
      res.on('error', () => {});
      res.destroy();
      req.destroy();
      const msg = err instanceof Error ? err.message : String(err);
      return {
        sourceId: source.id,
        url: source.url,
        ok: false,
        httpStatus: status,
        finalUrl: currentUrl,
        redirectChain,
        error: msg,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    sourceId: source.id,
    url: source.url,
    ok: false,
    finalUrl: currentUrl,
    redirectChain,
    error: '리다이렉트 처리 종료',
  };
}

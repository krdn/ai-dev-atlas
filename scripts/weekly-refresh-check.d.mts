import type { ClientRequest, IncomingMessage } from 'node:http';
import type { RequestOptions } from 'node:https';
import type { Readable } from 'node:stream';
import type { SourceRecord } from '../src/types/atlas';
import type { SourceProbeResult } from '../src/utils/weeklyRefresh';

export const DEFAULT_TIMEOUT_MS: number;
export const DEFAULT_MAX_BYTES: number;
export const DEFAULT_MAX_REDIRECTS: number;
export const DEFAULT_CONCURRENCY: number;

export interface VerifiedDnsRecord {
  address: string;
  family: 4 | 6;
}

export type DnsLookupFn = (
  hostname: string,
  options?: { all?: boolean },
) => Promise<Array<{ address: string; family?: number }>>;

export function isPrivateOrSpecialIp(ip: string): boolean;

export function assertPublicDns(
  hostname: string,
  options?: {
    lookupFn?: DnsLookupFn;
    timeoutMs?: number;
    totalTimeoutMs?: number;
    isBlockedIpFn?: (ip: string) => boolean;
  },
): Promise<VerifiedDnsRecord[]>;

export function createPinnedLookup(
  expectedHostname: string,
  pinnedRecords: readonly VerifiedDnsRecord[],
): (
  lookupHost: string,
  options: { all?: boolean } | ((err: Error | null, address?: string, family?: number) => void),
  callback?: (
    err: Error | null,
    addressOrList?: string | VerifiedDnsRecord[],
    family?: number,
  ) => void,
) => void;

export function readBodyCapped(
  input: Readable | ReadableStream<Uint8Array> | { body?: ReadableStream<Uint8Array> | null } | null,
  maxBytes?: number,
  opts?: { onTruncate?: () => void },
): Promise<{ text: string; truncated: boolean; byteLength: number }>;

export interface FetchRegisteredSourceSharedMods {
  isValidOfficialHttpsUrl: (rawUrl: string) => boolean;
  isAllowedRedirectUrl?: (
    source: Pick<SourceRecord, 'url' | 'allowedRedirectHosts'> | string,
    candidateUrl: string,
  ) => boolean;
  extractSemanticDocumentText: (
    rawBody: string,
    maxTextLength?: number,
  ) => { title: string; normalizedText: string; textTruncated?: boolean };
}

export interface PinnedHttpsConnection {
  req: ClientRequest;
  res: IncomingMessage;
  timer: ReturnType<typeof setTimeout>;
  markIntentionallyClosed: () => void;
  isIntentionallyClosed: () => boolean;
}

export function requestHttpsPinned(
  targetUrl: URL,
  verifiedRecords: readonly VerifiedDnsRecord[],
  options: {
    timeoutMs: number;
    totalTimeoutMs?: number;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    requestFn?: (options: RequestOptions | any, callback: (res: IncomingMessage | any) => void) => any;
    isBlockedIpFn?: (ip: string) => boolean;
    tlsCa?: string | Buffer | ReadonlyArray<string | Buffer>;
    connectPort?: number;
  },
): Promise<PinnedHttpsConnection>;

export interface FetchRegisteredSourceOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  lookupFn?: DnsLookupFn;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  requestFn?: (options: RequestOptions | any, callback: (res: IncomingMessage | any) => void) => any;
  /** 테스트 전용 내부 DI 훅 (CLI 옵션으로 노출 금지, 기본값: isPrivateOrSpecialIp) */
  isBlockedIpFn?: (ip: string) => boolean;
  /** 테스트 전용 로컬 자체서명 TLS CA 인증서 DI (CLI 옵션으로 노출 금지) */
  tlsCa?: string | Buffer | ReadonlyArray<string | Buffer>;
  /** 테스트 전용 로컬 임시 TLS 포트 연결 DI (URL 자체 포트 검증 통과 후에만 소켓 목적지에 사용) */
  connectPort?: number;
}

export function fetchRegisteredSource(
  source: Pick<SourceRecord, 'id' | 'url' | 'allowedRedirectHosts'>,
  sharedMods: FetchRegisteredSourceSharedMods,
  opts?: FetchRegisteredSourceOptions,
): Promise<SourceProbeResult>;

export interface ParsedWeeklyCliArgs {
  help: boolean;
  fixture: string | null;
  live: boolean;
  baseline: string | null;
  bootstrap: boolean;
  outReport: string | null;
  outBaseline: string | null;
  expectFailClosed: boolean;
  sourceIds: string[];
  timeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
  concurrency: number;
}

export function parseArgs(argv: readonly string[]): ParsedWeeklyCliArgs;

export function saveBaselineAtomically(params: {
  outPath: string;
  payload: unknown;
  hasFailures: boolean;
  allowOverwrite: boolean;
}): { written: boolean; outPath?: string; reason?: string };

export function runWeeklyRefreshCli(argv?: readonly string[]): Promise<number>;

import { STATION_BY_ID } from '../data';

/**
 * 역별 학습 진척 및 실습 완료 기록을 localStorage에 안전하게 저장·복원한다.
 * 쿠키/저장소 차단 브라우저에서 window.localStorage 접근 자체가 SecurityError를 던져도
 * 앱이 죽지 않도록 모든 저장소 접근을 try/catch 내부에 격리한다.
 */
export interface AtlasProgressState {
  version: 1;
  /** 현재 데이터셋에 존재하는 완료 표시 역 ID 목록 (중복 제거) */
  completedStations: string[];
  /** 역별 실습에서 선택한 옵션 ID 기록 */
  practiceAnswers: Record<string, string>;
}

export const PROGRESS_STORAGE_KEY = 'ai-dev-atlas:progress:v1';

export function createEmptyProgress(): AtlasProgressState {
  return {
    version: 1,
    completedStations: [],
    practiceAnswers: {},
  };
}

function getBrowserLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadProgress(storage?: Pick<Storage, 'getItem'> | null): {
  state: AtlasProgressState;
  storageAvailable: boolean;
  /** 향후 상위 스키마(version > 1)가 감지되면 덮어쓰기를 방지 */
  incompatibleVersion: boolean;
} {
  const target = storage === undefined ? getBrowserLocalStorage() : storage;
  if (!target) {
    return { state: createEmptyProgress(), storageAvailable: false, incompatibleVersion: false };
  }
  try {
    const raw = target.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return { state: createEmptyProgress(), storageAvailable: true, incompatibleVersion: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { state: createEmptyProgress(), storageAvailable: true, incompatibleVersion: false };
    }
    const record = parsed as Record<string, unknown>;
    if (typeof record.version === 'number' && record.version !== 1) {
      return { state: createEmptyProgress(), storageAvailable: true, incompatibleVersion: true };
    }

    const validCompleted = Array.isArray(record.completedStations)
      ? Array.from(
          new Set(
            record.completedStations.filter(
              (v): v is string => typeof v === 'string' && STATION_BY_ID.has(v),
            ),
          ),
        )
      : [];

    const validAnswers =
      record.practiceAnswers && typeof record.practiceAnswers === 'object'
        ? Object.fromEntries(
            Object.entries(record.practiceAnswers as Record<string, unknown>).filter(
              (entry): entry is [string, string] =>
                STATION_BY_ID.has(entry[0]) && typeof entry[1] === 'string',
            ),
          )
        : {};

    return {
      state: {
        version: 1,
        completedStations: validCompleted,
        practiceAnswers: validAnswers,
      },
      storageAvailable: true,
      incompatibleVersion: false,
    };
  } catch {
    return { state: createEmptyProgress(), storageAvailable: false, incompatibleVersion: false };
  }
}

export function saveProgress(
  state: AtlasProgressState,
  storage?: Pick<Storage, 'setItem'> | null,
): boolean {
  const target = storage === undefined ? getBrowserLocalStorage() : storage;
  if (!target) return false;
  try {
    target.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

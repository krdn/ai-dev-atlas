import type { SourceRecord, SourceVerificationStatus } from '../../types/atlas';

export type RawSourceRecord = Omit<SourceRecord, 'impactedStationIds'>;

/**
 * 출처 레코드 생성 기본 헬퍼.
 * 검증 근거 없이 기본값만으로 확인됨(verified) 처리되지 않도록
 * 기본 상태는 'unverified', 확인일은 null로 유지한다.
 */
export function s(
  id: string,
  category: SourceRecord['category'],
  organization: string,
  title: string,
  url: string,
  verificationNote: string,
  verificationStatus: SourceVerificationStatus = 'unverified',
  lastVerifiedAt: string | null = null,
): RawSourceRecord {
  return {
    id,
    category,
    organization,
    title,
    url,
    verificationStatus,
    lastVerifiedAt: verificationStatus === 'verified' ? lastVerifiedAt : null,
    verificationNote,
  };
}

/**
 * 사람이 HTTP 응답과 문서 대상을 직접 확인한 공식 출처 전용 헬퍼.
 * 확인일(YYYY-MM-DD)을 반드시 명시해야 한다.
 */
export function sv(
  id: string,
  category: SourceRecord['category'],
  organization: string,
  title: string,
  url: string,
  verificationNote: string,
  lastVerifiedAt: string,
): RawSourceRecord {
  return s(id, category, organization, title, url, verificationNote, 'verified', lastVerifiedAt);
}

import type { SourceRecord, SourceVerificationStatus } from '../../types/atlas';

export type RawSourceRecord = Omit<SourceRecord, 'impactedStationIds'>;

export function s(
  id: string,
  category: SourceRecord['category'],
  organization: string,
  title: string,
  url: string,
  verificationNote: string,
  verificationStatus: SourceVerificationStatus = 'verified',
  lastVerifiedAt: string | null = verificationStatus === 'verified' ? '2026-12-24' : null,
): RawSourceRecord {
  return {
    id,
    category,
    organization,
    title,
    url,
    verificationStatus,
    lastVerifiedAt,
    verificationNote,
  };
}

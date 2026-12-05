export type OfficeUsageAnalyticsParams = Record<string, unknown>;

export function useOfficeUsageAnalyticsViewModel(_params: OfficeUsageAnalyticsParams) {
  return { loading: false, error: null, data: null };
}
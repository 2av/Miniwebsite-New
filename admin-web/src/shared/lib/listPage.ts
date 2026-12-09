export function listPageCount(data: { totalCount: number; pageSize: number } | null | undefined): number {
  return data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1
}

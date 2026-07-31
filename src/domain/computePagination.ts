export interface PaginationResult {
  page: number;
  totalPages: number;
  from: number;
  size: number;
}

/**
 * totalPages = total===0 ? 1 : ceil(total/pageSize); page se clampa a [0, totalPages-1].
 * pageSize <= 0 lanza RangeError. requestedPage negativo se clampa a 0.
 */
export function computePagination(total: number, pageSize: number, requestedPage: number): PaginationResult {
  if (pageSize <= 0) {
    throw new RangeError('pageSize debe ser mayor que 0');
  }

  const totalPages = total === 0 ? 1 : Math.ceil(total / pageSize);
  const page = Math.min(Math.max(requestedPage, 0), totalPages - 1);
  const from = page * pageSize;

  return { page, totalPages, from, size: pageSize };
}

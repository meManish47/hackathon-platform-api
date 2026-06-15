export interface PaginationParams {
  page: number;
  limit: number;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export const parsePagination = (
  query: Record<string, any>,
  defaults = { page: 1, limit: 20 }
): PaginationParams => {
  const page = Math.max(1, parseInt(query.page) || defaults.page);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || defaults.limit));
  return { page, limit };
};

export const buildPaginatedResponse = <T>(
  data: T[],
  total: number,
  { page, limit }: PaginationParams
): PaginatedResult<T> => {
  const totalPages = Math.ceil(total / limit);
  return {
    data,
    meta: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

export const getPrismaSkip = ({ page, limit }: PaginationParams): number =>
  (page - 1) * limit;

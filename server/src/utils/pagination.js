/**
 * Standard cursor and offset pagination helper for controller list endpoints
 */

export function parsePagination(query = {}, defaultLimit = 20, maxLimit = 100) {
  let limit = parseInt(query.limit, 10);
  if (isNaN(limit) || limit <= 0) {
    limit = defaultLimit;
  }
  if (limit > maxLimit) {
    limit = maxLimit;
  }

  const cursor = query.cursor ? String(query.cursor).trim() : null;
  const page = parseInt(query.page, 10);
  const skip = !isNaN(page) && page > 0 ? (page - 1) * limit : 0;

  return {
    limit,
    cursor,
    page: !isNaN(page) && page > 0 ? page : 1,
    skip
  };
}

export function buildPaginationMeta(items = [], limit = 20, cursorField = '_id') {
  const hasMore = items.length === limit;
  const lastItem = items.length > 0 ? items[items.length - 1] : null;
  const nextCursor = lastItem
    ? (lastItem[cursorField] ? String(lastItem[cursorField]) : null)
    : null;

  return {
    limit,
    hasMore,
    nextCursor
  };
}

export default {
  parsePagination,
  buildPaginationMeta
};

export type Paged<T> = {
  items: T[];
  /** 1-based, kept inside 1..pages. */
  page: number;
  pages: number;
  total: number;
  /** 1-based positions of the first and last item shown; 0 when nothing matches. */
  first: number;
  last: number;
};

/** One page of a list already in memory. A page number outside the range (or not a number) shows the nearest page. */
export function paginate<T>(items: T[], requested: number, size: number): Paged<T> {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Number.isFinite(requested) ? Math.min(pages, Math.max(1, Math.trunc(requested))) : 1;
  const start = (page - 1) * size;
  const slice = items.slice(start, start + size);
  return { items: slice, page, pages, total: items.length, first: slice.length ? start + 1 : 0, last: start + slice.length };
}

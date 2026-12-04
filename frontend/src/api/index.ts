import { auth, mockMode } from '../auth';
import { createHttpApi } from './http';
import { createMockApi } from './mock';
import type { Page, PageQuery } from '../types';

export const api = mockMode ? createMockApi(auth.getSession) : createHttpApi(import.meta.env.VITE_API_BASE_URL ?? '', auth);

export async function allPages<T>(fetchPage: (query: PageQuery) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [], seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await fetchPage({ limit: 100, ...(cursor ? { cursor } : {}) });
    items.push(...page.items);
    cursor = page.next_cursor ?? undefined;
    if (cursor && seen.has(cursor)) throw new Error('The API repeated a pagination cursor.');
    if (cursor) seen.add(cursor);
  } while (cursor);
  return items;
}

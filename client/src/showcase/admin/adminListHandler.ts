import { http, HttpResponse } from "msw";

/**
 * An admin list endpoint that keeps only rows matching every filter in the
 * request's query string. `fields` maps a filter name to the row's value.
 */
export const adminListHandler = <T>(
  path: string,
  rows: T[],
  fields: Record<string, (row: T) => string | undefined>
) =>
  http.get(path, ({ request }) => {
    const params = new URL(request.url).searchParams;
    const results = rows.filter((row) =>
      Object.entries(fields).every(([name, value]) => {
        const wanted = params.get(name)?.toLowerCase();
        return !wanted || (value(row) ?? "").toLowerCase().includes(wanted);
      })
    );
    return HttpResponse.json({ results, total: results.length });
  });

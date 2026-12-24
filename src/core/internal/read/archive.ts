import { unzipSync, zipSync } from 'fflate';
import { type InputFile, InputProblem } from '../../types.ts';
import type { Meta } from './table.ts';
export const base = (s: string) => (s.split(/[\\/]/).at(-1) ?? '').toLowerCase();
export function validate(name: string) {
  if (
    !name ||
    /[:\\\0]|^\/|(?:^|\/)\.\.(?:\/|$)|(?:^|\/)(__proto__|constructor|prototype)(?:\/|$)/.test(name)
  )
    throw new InputProblem('path');
}
export function unpack(file: InputFile) {
  let total = 0,
    count = 0;
  try {
    const data = unzipSync(file.bytes, {
      filter: (f) => {
        validate(f.name);
        total += f.originalSize;
        if (++count > 10000 || total > 1e9 || total > file.bytes.length * 200) throw new InputProblem('size');
        return !f.name.endsWith('/');
      },
    });
    return Object.entries(data).map(([name, bytes]) => ({ name, bytes }));
  } catch (e) {
    if (e instanceof InputProblem) throw e;
    throw new InputProblem('package');
  }
}
export const zip = (files: readonly InputFile[]) =>
  zipSync(Object.fromEntries(files.map((f) => [f.name, f.bytes])), { mtime: new Date(2000, 0, 1) });
const attr = (s: string, key: string, fallback = '') =>
  new RegExp(`\\b${key}\\s*=\\s*["']([^"']*)`)
    .exec(s)?.[1]
    ?.replaceAll('\\t', '\t')
    .replaceAll('&quot;', '"') ?? fallback;
export function metadata(xml: string): Meta[] {
  const result: Meta[] = [];
  for (const m of xml
    .replaceAll(/<(\/?)\w+:/g, '<$1')
    .matchAll(/<(core|extension)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const [, type, head = '', body = ''] = m,
      fields: string[] = [],
      defaults: Record<string, string> = Object.create(null);
    const id = Number(attr(/<(?:coreid|id)\b[^>]*>/.exec(body)?.[0] ?? '', 'index', '0'));
    if (!Number.isInteger(id) || id < 0 || id >= 4096) throw new InputProblem('package');
    fields[id] = type === 'core' ? 'occurrenceID' : 'coreid';
    for (const [tag] of body.matchAll(/<field\b[^>]*>/g)) {
      const name = attr(tag, 'term').split('/').at(-1) ?? '',
        index = attr(tag, 'index');
      if (index === '') defaults[name] = attr(tag, 'default');
      else if (+index < 4096) fields[+index] = name;
      else throw new InputProblem('package');
    }
    const line = attr(head, 'linesTerminatedBy', '\n').replaceAll('\\r', '\r').replaceAll('\\n', '\n');
    if (!['\n', '\r', '\r\n'].includes(line)) throw new InputProblem('package');
    result.push({
      line,
      fields: Array.from(fields, (x) => x || ''),
      defaults,
      id,
      path: /<location>([^<]+)</.exec(body)?.[1]?.trim() ?? '',
      sep: attr(head, 'fieldsTerminatedBy', ','),
      quote: attr(head, 'fieldsEnclosedBy', '"'),
      enc: attr(head, 'encoding', 'utf-8'),
      skip: Number(attr(head, 'ignoreHeaderLines', '0')),
    });
  }
  if (!result.length || !/<(?:\w+:)?core\b/.test(xml)) throw new InputProblem('package');
  return result;
}

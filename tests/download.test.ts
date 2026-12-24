import { resolveObjectURL } from 'node:buffer';
import { expect, it, vi } from 'vitest';
import { clearDownloads, download } from '../src/web/download.ts';

it('clearing a survey immediately revokes every live URL including pending downloads', () => {
  const urls: string[] = [];
  vi.useFakeTimers();
  vi.stubGlobal('document', {
    createElement: () => ({
      href: '',
      click() {
        urls.push(this.href);
      },
    }),
  });
  try {
    for (const file of ['survey.csv', 'PRIVATE-identifiers.csv', 'report.txt'])
      download(new Blob(['invented']), file);
    expect(urls.every((u) => resolveObjectURL(u))).toBe(true);
    clearDownloads();
    expect(urls.every((u) => !resolveObjectURL(u))).toBe(true);
    vi.runAllTimers();
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

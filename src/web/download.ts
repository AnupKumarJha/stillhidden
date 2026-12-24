// A blob URL stays readable even after its button disappears. Release every
// outstanding download when the user clears the survey or leaves the page.
const active = new Set<string>();
function release(url: string) {
  if (active.delete(url)) URL.revokeObjectURL(url);
}
export function clearDownloads() {
  for (const url of active) release(url);
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  active.add(url);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => release(url), 30000);
}

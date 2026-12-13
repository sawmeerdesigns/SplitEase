// Backup / CSV files on the web: a download, and a file input to read one back.
export async function saveTextFile(name: string, mime: string, text: string): Promise<void> {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** The picked file's text, or null when the picker was closed. */
export function pickTextFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const f = input.files?.[0];
      resolve(f ? f.text() : null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

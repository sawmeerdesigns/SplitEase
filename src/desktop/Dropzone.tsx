// Adapted from BoardUI (MIT), components/base/file-upload/file-upload.tsx. See ./LICENSE-BoardUI.
import { useRef, useState } from 'react';
import { Icon } from '@/shared/components/icons';
import { useScheme } from '@/shared/theme';
import { FOCUS } from './Sidebar';
import { UNREADABLE_PHOTO, imageDecodes } from '@/shared/imageDecodes';

// Same types and size as the storage buckets accept (supabase/schema.sql), so a picked photo is never refused on upload.
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const MAX_BYTES = 5 * 1024 * 1024;

const readDataUrl = (f: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });

/**
 * Desktop image picker: drop a photo or click to choose one. Hands back a data: URL, the same thing the web
 * image picker produced (a blob: URL would die on reload), so the screens' existing storage path is unchanged.
 * With `image` set it shows that picture; `onRemove` adds a Remove button.
 */
export function Dropzone({ label, image, onPick, onRemove, tall }: {
  label: string; image?: string | null; onPick: (dataUrl: string) => void; onRemove?: () => void; tall?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');

  const take = async (f: File | undefined) => {
    if (!f) return;
    if (!TYPES.includes(f.type)) return setError('Choose a JPG, PNG or WebP photo');
    if (f.size > MAX_BYTES) return setError('That photo is larger than 5 MB');
    setError('');
    try {
      const url = await readDataUrl(f);
      // HEIC is only drawable in Safari: elsewhere it would be a blank picture (and a blank QR on share links)
      if (!(await imageDecodes(url))) return setError(UNREADABLE_PHOTO);
      onPick(url);
    } catch {
      setError('Couldn’t read that file');
    }
  };

  return (
    <div className="flex w-full flex-col gap-2">
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            input.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files?.[0]);
        }}
        className={`group flex w-full cursor-pointer items-center justify-center gap-4 rounded-xl border-2 border-dashed px-4 transition-colors duration-200 ${over ? 'border-brand bg-surface-2' : 'border-line bg-surface hover:border-muted'} ${tall ? 'h-[164px] flex-col gap-3' : 'min-h-[88px] py-3'} ${FOCUS}`}
      >
        <input
          ref={input}
          type="file"
          accept={TYPES.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ''; // picking the same file again still fires
            take(f);
          }}
        />
        {image ? (
          <img src={image} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-surface-2 object-cover" />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2">
            <Icon name="cloud-upload" size={22} color={over ? '#447acb' : '#aaa195'} />
          </span>
        )}
        <span className={`flex min-w-0 flex-col ${tall ? 'items-center text-center' : ''}`}>
          <span className={`text-sm ${error ? 'text-owe' : 'text-ink'}`}>{error || label}</span>
          <span className="text-xs text-muted">
            Drop {image ? 'a new photo here' : 'a photo here'} or <span className="text-brand">choose one</span>. JPG, PNG or WebP, up to 5 MB
          </span>
        </span>
      </div>
      {onRemove && (
        <button type="button" onClick={onRemove} className={`h-9 self-start cursor-pointer rounded-lg bg-owe/10 transition-colors px-4 text-sm font-semibold text-owe hover:bg-owe/20 ${FOCUS}`}>
          Remove
        </button>
      )}
    </div>
  );
}

/** Native date picker for desktop web; same YYYY-MM-DD text the mobile field takes. */
export function DateInput({ value, onChange, label }: { value: string; onChange: (day: string) => void; label: string }) {
  const scheme = useScheme(); // the browser's calendar icon and popup follow the app theme
  return (
    <input
      type="date"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      style={{ colorScheme: scheme }}
      className="mb-3 h-12 w-full rounded-lg border border-line bg-surface px-3.5 text-base text-ink outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/25"
    />
  );
}

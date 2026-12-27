import { Check, MapPin, Search } from 'lucide-react';
import { useId, useState } from 'react';
import type { Place } from '../../shared/types';
import { api, errorMessage } from '../lib/api';
import { Button } from './ui';

/**
 * Looks a place up only when the user presses Enter or Find, never while typing: the free map
 * service allows one request a second and forbids autocomplete.
 */
export function PlacePicker({
  label,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
  error?: string;
  hint?: string;
}) {
  const id = useId();
  const [text, setText] = useState(value?.label ?? '');
  const [results, setResults] = useState<Place[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function find() {
    const query = text.trim();
    if (busy) return;
    setResults(null);
    if (query.length < 3) return setMessage('Type at least 3 characters');
    setBusy(true);
    setMessage(null);
    try {
      const places = await api.get<Place[]>(`/geo/search?${new URLSearchParams({ q: query })}`);
      setResults(places);
      setMessage(
        places.length ? 'Choose one of the places below' : 'No place found. Try adding the city, or a nearby landmark.',
      );
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function choose(place: Place) {
    setText(place.label);
    setResults(null);
    setMessage(null);
    onChange(place);
    document.getElementById(id)?.focus();
  }

  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-bold mb-1.5">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          className="input focus-ring min-w-0"
          value={text}
          maxLength={200}
          autoComplete="off"
          placeholder="Area, landmark or address"
          aria-invalid={error && !value ? true : undefined}
          aria-describedby={`${id}-status`}
          onChange={(e) => {
            setText(e.target.value);
            setResults(null);
            setMessage(null);
            if (value) onChange(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            // Enter looks the place up. Once a place is chosen, it submits the form as usual.
            if (!value && text.trim()) {
              e.preventDefault();
              void find();
            }
          }}
        />
        <Button variant="secondary" busy={busy} onClick={() => void find()} aria-label={`Find ${label}`}>
          {!busy && <Search size={16} aria-hidden />}
          Find
        </Button>
      </div>
      <div id={`${id}-status`} aria-live="polite" className="text-[12.5px] mt-1.5">
        {value ? (
          <span className="flex items-center gap-1 font-semibold" style={{ color: 'var(--growth)' }}>
            <Check size={14} aria-hidden /> Place selected
          </span>
        ) : (
          <>
            {error && !message && <span className="error-text text-[13px] font-semibold">{error}</span>}
            {!error && !message && hint && <span className="muted">{hint}</span>}
            {message && <span className="muted font-semibold">{message}</span>}
          </>
        )}
      </div>
      {results && results.length > 0 && (
        <ul className="panel mt-2 overflow-hidden" aria-label={`Results for ${label}`}>
          {results.map((place) => (
            <li key={`${place.lat},${place.lng},${place.label}`}>
              <button
                type="button"
                className="focus-ring w-full text-left flex items-start gap-2 px-4 py-3 text-[14px] hover:bg-[var(--surface-hover)]"
                onClick={() => choose(place)}
              >
                <MapPin size={16} className="shrink-0 mt-0.5" color="var(--spark)" aria-hidden />
                {place.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

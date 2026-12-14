/**
 * Location picker backed by OpenStreetMap Nominatim (through our API).
 * Nominatim's usage policy forbids search-as-you-type, so the user types a place
 * and presses Enter or "Find" to see matches, then picks one.
 * With `allowText`, a plain typed name is also accepted (text search fallback).
 */
import { useId, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import type { GeoPlace, PlaceDTO } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { restOfPlace, shortPlace } from '../lib/format';

interface Props {
  label: string;
  value: PlaceDTO | null;
  onChange: (place: PlaceDTO | null) => void;
  error?: string;
  placeholder?: string;
  /** Search pages accept free text when no place was picked. */
  text?: string;
  onTextChange?: (text: string) => void;
  canSearch?: boolean;
}

export function LocationField({ label, value, onChange, error, placeholder, text, onTextChange, canSearch = true }: Props) {
  const id = useId();
  const [query, setQuery] = useState(text ?? '');
  const [results, setResults] = useState<GeoPlace[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  async function find() {
    if (query.trim().length < 3) {
      setSearchError('Type at least 3 characters');
      return;
    }
    setBusy(true);
    setSearchError(null);
    try {
      const res = await api<{ items: GeoPlace[] }>('/geo/search', { query: { q: query.trim() } });
      setResults(res.items);
      if (!res.items.length) setSearchError('No places found. Try adding the city name.');
    } catch (err) {
      setResults(null);
      setSearchError(err instanceof ApiError && err.status === 401 ? 'Sign in to search places on the map' : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (value) {
    return (
      <div>
        <div className="field-label">{label}</div>
        <div className="input flex items-center gap-3" style={{ minHeight: 44 }}>
          <MapPin size={16} color="var(--growth)" className="shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="font-bold truncate">{shortPlace(value.label)}</div>
            <div className="t-small t-dim truncate">{restOfPlace(value.label)}</div>
          </div>
          <button type="button" className="btn-ghost rounded-full p-1.5" onClick={() => { onChange(null); setResults(null); }} aria-label={`Change ${label.toLowerCase()}`}>
            <X size={16} />
          </button>
        </div>
      </div>
    );
  }

  const shownError = searchError ?? error;
  return (
    <div className="relative">
      <label htmlFor={id} className="field-label">{label}</label>
      <div className="flex gap-2">
        <input
          id={id}
          className="input"
          value={query}
          placeholder={placeholder}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={shownError ? `${id}-err` : undefined}
          onChange={(event) => { setQuery(event.target.value); onTextChange?.(event.target.value); setResults(null); setSearchError(null); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && canSearch) {
              event.preventDefault();
              void find();
            }
          }}
          autoComplete="off"
        />
        {canSearch && (
          <button type="button" onClick={() => void find()} className="btn btn-secondary shrink-0" disabled={busy} aria-label={`Find ${label.toLowerCase()} on the map`}>
            <Search size={15} aria-hidden /> <span className="hidden sm:inline">{busy ? 'Finding…' : 'Find'}</span>
          </button>
        )}
      </div>
      {shownError && <div id={`${id}-err`} className="field-error">{shownError}</div>}
      {results && results.length > 0 && (
        <ul className="panel absolute z-20 left-0 right-0 mt-1.5 py-1 max-h-72 overflow-y-auto shadow-lg" role="listbox" aria-label={`${label} matches`}>
          {results.map((place) => (
            <li key={`${place.lat},${place.lng}`}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="w-full text-left px-4 py-2.5 hover:bg-[var(--surface-hover)]"
                onClick={() => { onChange({ label: place.label, lat: place.lat, lng: place.lng }); setResults(null); }}
              >
                <div className="font-bold">{shortPlace(place.label)}</div>
                <div className="t-small t-dim">{restOfPlace(place.label)}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

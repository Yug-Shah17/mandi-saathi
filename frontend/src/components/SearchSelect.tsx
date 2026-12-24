import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, XIcon } from "lucide-react";

interface SearchSelectProps {
  id: string;
  value: string;
  options: string[];
  onChange: (next: string) => void;
  placeholder?: string;
}

/**
 * Searchable dropdown that ALWAYS opens showing the full list (unlike native
 * <datalist>, which hides other options when a value is already typed).
 */
export function SearchSelect({
  id,
  value,
  options,
  onChange,
  placeholder,
}: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const filtered = query.trim()
    ? options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  const commit = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          value={open ? query : value}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onChange={(e) => {
            const v = e.target.value;
            setOpen(true);
            setQuery(v);
            onChange(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              setQuery("");
            } else if (e.key === "Enter" && open && filtered.length > 0) {
              e.preventDefault();
              commit(filtered[0]);
            }
          }}
          className="h-11 w-full rounded-md border border-input bg-background px-3 pr-16 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        />
        <div className="absolute right-1 flex items-center">
          {value && (
            <button
              type="button"
              aria-label={`Clear ${id}`}
              onClick={() => {
                onChange("");
                setQuery("");
                setOpen(true);
              }}
              className="flex size-8 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label={`Toggle ${id} list`}
            onClick={() => {
              setOpen((prev) => !prev);
              setQuery("");
            }}
            className="flex size-8 items-center justify-center rounded text-muted-foreground hover:text-foreground"
          >
            <ChevronDownIcon className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {open && (
        <ul
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-md border border-border bg-card py-1 shadow-lg"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted-foreground">No matches found</li>
          ) : (
            filtered.map((opt) => (
              <li key={opt}>
                <button
                  type="button"
                  role="option"
                  aria-selected={opt === value}
                  onClick={() => commit(opt)}
                  className={`flex min-h-10 w-full items-center justify-between px-3 text-left text-sm hover:bg-muted ${
                    opt === value ? "bg-muted/70 font-semibold text-[#265432]" : ""
                  }`}
                >
                  <span>{opt}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

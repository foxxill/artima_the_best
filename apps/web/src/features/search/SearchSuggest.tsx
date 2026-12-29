import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import type { SearchSuggestResponse } from '../../api/search-types';
import { brandPath, categoryPath, searchPath } from '../../app/paths';
import { SearchIcon } from '../../ui/icons';
import { useSearchSuggest } from './queries';

interface Suggestion {
  readonly key: string;
  readonly label: string;
  readonly group: string;
  readonly to: string;
}

/** Подсказки строки поиска (`AI-F02`, этап 5.1): запросы, категории, бренды, материалы. */
function buildSuggestions(data: SearchSuggestResponse | undefined): Suggestion[] {
  if (!data) {
    return [];
  }
  const items: Suggestion[] = [];
  for (const query of data.queries) {
    items.push({ key: `q:${query}`, label: query, group: 'Запрос', to: searchPath(query) });
  }
  for (const category of data.categories) {
    items.push({
      key: `c:${category.slug}`,
      label: category.name,
      group: 'Категория',
      to: categoryPath(category.slug),
    });
  }
  for (const brand of data.brands) {
    items.push({
      key: `b:${brand.slug}`,
      label: brand.name,
      group: 'Бренд',
      to: brandPath(brand.slug),
    });
  }
  for (const material of data.materials) {
    items.push({
      key: `m:${material.code}:${material.slug}`,
      label: material.value,
      group: 'Материал',
      to: searchPath(material.value),
    });
  }
  return items.slice(0, 10);
}

/**
 * Строка поиска с автодополнением (`AI-F01`/`AI-F02`, этап 5.1): комбобокс с
 * задержкой 200 мс, управлением стрелками и закрытием по клику вне поля.
 */
export function SearchBox({ initialQuery }: { readonly initialQuery: string }) {
  const navigate = useNavigate();
  const [value, setValue] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), 200);
    return () => clearTimeout(timer);
  }, [value]);

  useEffect(() => {
    function onClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const suggest = useSearchSuggest(debounced);
  const suggestions = buildSuggestions(suggest.data);
  const expanded = open && suggestions.length > 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOpen(false);
    void navigate(searchPath(value.trim()));
  }

  function choose(target: Suggestion) {
    setOpen(false);
    setActive(-1);
    void navigate(target.to);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!expanded) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current) => (current + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) => (current - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      const target = suggestions[active];
      if (target) {
        choose(target);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative order-last w-full md:order-none md:ml-auto md:w-64 lg:w-80"
    >
      <form
        role="search"
        onSubmit={submit}
        className="flex w-full items-center gap-2 rounded-full border border-line bg-white px-4 py-2.5 text-muted"
      >
        <SearchIcon />
        <input
          type="search"
          name="q"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-label="Поиск товаров"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${String(active)}` : undefined}
          placeholder="Поиск необычных вещей…"
          className="w-full bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
        />
        <button type="submit" className="sr-only">
          Найти
        </button>
      </form>

      {expanded ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Подсказки поиска"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-auto rounded-btn border border-line bg-white py-1 shadow-lg"
        >
          {suggestions.map((item, index) => (
            <li
              key={item.key}
              id={`${listId}-${String(index)}`}
              role="option"
              aria-selected={index === active}
            >
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(item);
                }}
                className={`flex w-full items-center gap-2 px-4 py-2 text-left text-sm no-underline ${
                  index === active ? 'bg-paper text-ink' : 'text-ink hover:bg-paper'
                }`}
              >
                <span className="w-20 shrink-0 text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                  {item.group}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

import { Chip } from '../../ui/Chip';

/** Кураторские коллекции: теги товара, не категории. */
export const COLLECTION_TAGS = [
  { tag: 'лимит', label: 'Лимит' },
  { tag: 'кастом', label: 'Кастом' },
  { tag: 'ручная работа', label: 'Ручная работа' },
] as const;

interface CollectionChipsProps {
  readonly active: readonly string[];
  readonly onToggle: (tag: string) => void;
}

export function CollectionChips({ active, onToggle }: CollectionChipsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="label-micro mr-1">Коллекции</span>
      {COLLECTION_TAGS.map(({ tag, label }) => (
        <Chip
          key={tag}
          active={active.includes(tag)}
          onClick={() => onToggle(tag)}
          className="px-2.5 py-1 text-xs"
        >
          {label}
        </Chip>
      ))}
    </div>
  );
}

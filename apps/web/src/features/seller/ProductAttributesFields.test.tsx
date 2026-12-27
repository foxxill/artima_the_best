import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  AttributeValueType,
  PublicTaxonomyDefinition,
  PublicTaxonomyOption,
} from '../../api/types';
import { ProductAttributesFields } from './ProductAttributesFields';

function option(slug: string, value: string): PublicTaxonomyOption {
  return { slug, value, position: 0, productCount: 0 };
}

function definition(
  code: string,
  name: string,
  type: AttributeValueType,
  overrides: Partial<PublicTaxonomyDefinition> = {},
): PublicTaxonomyDefinition {
  return {
    id: `d-${code}`,
    categoryId: 'c1',
    code,
    name,
    help: null,
    type,
    unit: null,
    isRequired: false,
    isFilterable: false,
    includeDescendants: true,
    position: 0,
    options: [],
    ...overrides,
  };
}

const definitions = [
  definition('material', 'Материал', 'MULTISELECT', {
    isRequired: true,
    options: [option('hlopok', 'Хлопок'), option('len', 'Лён')],
  }),
  definition('razmer', 'Размер', 'SELECT', { options: [option('m', 'M')] }),
  definition('ves', 'Вес', 'NUMBER', { unit: 'кг' }),
  definition('uhod', 'Уход', 'TEXT'),
  definition('ruchnaya', 'Ручная работа', 'BOOL'),
  definition('gabarity', 'Габариты', 'DIMENSIONS', { unit: 'см' }),
];

function renderFields(
  drafts: Record<string, Record<string, unknown>> = {},
  missingNames: readonly string[] = [],
) {
  const onChange = vi.fn();
  render(
    <ProductAttributesFields
      definitions={definitions}
      drafts={drafts}
      missingNames={missingNames}
      onChange={onChange}
    />,
  );
  return onChange;
}

describe('ProductAttributesFields', () => {
  it('строит контрол по типу и отмечает обязательную характеристику', () => {
    renderFields();

    expect(screen.getByRole('group', { name: 'Материал' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Размер' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Вес' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Уход' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Ручная работа' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Габариты: длина' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Габариты: ширина' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Габариты: высота' })).toBeInTheDocument();
    expect(screen.getByText('*')).toBeInTheDocument();
    expect(screen.getByText(', кг')).toBeInTheDocument();
  });

  it('отдаёт значения в форме API и умеет очищать поле', () => {
    const onChange = renderFields();

    fireEvent.change(screen.getByRole('combobox', { name: 'Размер' }), {
      target: { value: 'm' },
    });
    expect(onChange).toHaveBeenCalledWith('razmer', { option: 'm' });

    fireEvent.click(screen.getByLabelText('Хлопок'));
    expect(onChange).toHaveBeenCalledWith('material', { options: ['hlopok'] });

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Вес' }), {
      target: { value: '1.5' },
    });
    expect(onChange).toHaveBeenCalledWith('ves', { number: '1.5' });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ручная работа' }));
    expect(onChange).toHaveBeenCalledWith('ruchnaya', { bool: true });

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Габариты: длина' }), {
      target: { value: '30' },
    });
    expect(onChange).toHaveBeenCalledWith('gabarity', {
      length: '30',
      width: '',
      height: '',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Очистить Вес' }));
    expect(onChange).toHaveBeenCalledWith('ves', { number: '' });
  });

  it('показывает значения из черновика и подсказку о незаполненных обязательных', () => {
    renderFields({ ves: { number: '2' } }, ['Материал']);

    expect(screen.getByRole('spinbutton', { name: 'Вес' })).toHaveValue(2);
    expect(screen.getByText(/Для публикации заполните: Материал/)).toBeInTheDocument();
  });

  it('без определений объясняет, что словарь ведёт администратор', () => {
    render(<ProductAttributesFields definitions={[]} drafts={{}} onChange={vi.fn()} />);

    expect(screen.getByText(/словарь ведёт администратор/)).toBeInTheDocument();
  });
});

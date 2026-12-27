/** Адрес доставки покупателя (этап 2 «Кабинеты v1»). */
export interface Address {
  readonly id: string;
  readonly accountId: string;
  readonly recipientName: string;
  readonly phone: string;
  readonly city: string;
  readonly street: string;
  readonly building: string | null;
  readonly apartment: string | null;
  readonly postalCode: string | null;
  readonly comment: string | null;
  readonly isDefault: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Обязательные поля адреса; `null` в необязательных — «не заполнено». */
export interface AddressInput {
  readonly recipientName: string;
  readonly phone: string;
  readonly city: string;
  readonly street: string;
  readonly building?: string | null;
  readonly apartment?: string | null;
  readonly postalCode?: string | null;
  readonly comment?: string | null;
}

/** `undefined` — поле не пришло и не меняется; `null` — очистить. */
export interface AddressPatch extends Partial<AddressInput> {
  readonly isDefault?: boolean;
}

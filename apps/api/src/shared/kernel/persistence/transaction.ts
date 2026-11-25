declare const transactionBrand: unique symbol;

/**
 * Непрозрачный маркер транзакции для `domain`/`application`.
 *
 * Prisma в эти слои не проникает (depcruise `prisma-not-in-domain-or-application`),
 * поэтому сервисы передают друг другу этот тип, а приведение к
 * `Prisma.TransactionClient` делает инфраструктура.
 */
export interface DbTransaction {
  readonly [transactionBrand]: true;
}

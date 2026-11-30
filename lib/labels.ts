/** "Cartão Nubank" sem repetir a palavra quando o nome já começa com "Cartão". */
export function cardLabel(name: string): string {
  return /^cart[aã]o\b/i.test(name.trim()) ? name : `Cartão ${name}`;
}

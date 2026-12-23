export function parseInteger(text: string): number | null {
  const trimmedText = text.trim();

  if (!/^\d+$/.test(trimmedText)) {
    return null;
  }

  return Number(trimmedText);
}

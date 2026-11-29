// Troca os nomes de cor internos do motor pelos personagens exibidos.
const COLOR_NAME: Record<string, string> = {
  red: 'Samurai',
  blue: 'Oni',
  yellow: 'Kitsune',
  green: 'Daruma',
};

export function prettify(text: string): string {
  return text.replace(/\b(red|blue|yellow|green)\b/g, (m) => COLOR_NAME[m] ?? m);
}

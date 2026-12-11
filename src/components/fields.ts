export const parseNum = (s: string) => Number(s.replace(',', '.').replace(/\s/g, ''));
export const toField = (n: number | undefined) => (n === undefined ? '' : String(n));

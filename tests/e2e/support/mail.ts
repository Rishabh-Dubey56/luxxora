import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { MAIL_DIR } from '../stack.ts';

/** The newest email of one kind to one address. The API writes mail to disk outside production. */
export async function readMail(to: string, template: string, { after = 0, timeout = 25_000 } = {}): Promise<string> {
  const end = Date.now() + timeout;
  for (;;) {
    const files = await readdir(MAIL_DIR).catch(() => [] as string[]);
    const mine = files.filter((f) => f.endsWith(`-${template}-${to}.txt`) && Number(f.split('-')[0]) >= after).sort();
    if (mine.length) return readFile(path.join(MAIL_DIR, mine.at(-1)!), 'utf8');
    if (Date.now() > end) throw new Error(`No ${template} email for ${to}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** The path of the first link in an email that contains `part`, such as "/verify-email". */
export async function mailLink(to: string, template: string, part: string, options?: { after?: number }): Promise<string> {
  const text = await readMail(to, template, options);
  const link = text.match(/https?:\/\/\S+/g)?.find((l) => l.includes(part));
  if (!link) throw new Error(`No link to ${part} in the ${template} email`);
  const url = new URL(link);
  return url.pathname + url.search;
}

export async function countMail(to: string, template: string): Promise<number> {
  const files = await readdir(MAIL_DIR).catch(() => [] as string[]);
  return files.filter((f) => f.endsWith(`-${template}-${to}.txt`)).length;
}

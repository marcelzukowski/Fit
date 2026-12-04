import { googleClientId, sourceIds, type Settings } from './sheets';

const invalidFile = () => new Error('Nieprawidłowy plik konfiguracji Fit.');

export async function readConfiguration(file: File): Promise<Settings> {
  if (file.size > 4096) throw invalidFile();
  let value: unknown;
  try { value = JSON.parse(await file.text()); }
  catch { throw invalidFile(); }
  if (!value || typeof value !== 'object') throw invalidFile();
  const { version, clientId, book, diary, tracker } = value as Record<string, unknown>;
  if (version !== 1 || typeof clientId !== 'string' || typeof book !== 'string' ||
      typeof diary !== 'string' || typeof tracker !== 'string') throw invalidFile();
  return { clientId: googleClientId(clientId), ...sourceIds({ book, diary, tracker }) };
}

export function downloadConfiguration(settings: Settings) {
  const configuration = { version: 1, clientId: googleClientId(settings.clientId), ...sourceIds(settings) };
  const blob = new Blob([JSON.stringify(configuration, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'fit-konfiguracja.json';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

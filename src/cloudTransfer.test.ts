import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readCloudImport } from './cloudTransfer';
import { loadLocal } from './local';
import { makeWorkspace, type Workspace } from './workspace';

vi.mock('./local', () => ({ loadLocal: vi.fn() }));
const load = vi.mocked(loadLocal);
const stamp = '2026-12-04T10:00:00Z';
const legacy: Workspace = {
  ...makeWorkspace('demo'), mode: 'google', bookAt: stamp, readAt: stamp,
  settings: { clientId: 'private-test-client', book: 'private-test-book', diary: '', tracker: '' },
};

describe('przeniesienie lokalnej kopii Fit', () => {
  beforeEach(() => load.mockReset());

  it('odczytuje dane z poprzedniego Fit i pomija konfigurację arkuszy', async () => {
    load.mockResolvedValue(legacy);
    const copy = await readCloudImport();
    expect(load).toHaveBeenCalledWith('workspace:google');
    expect(copy).toMatchObject({ readAt: stamp, data: { book: legacy.book, tracker: legacy.tracker } });
    expect(copy.data).not.toHaveProperty('settings');
  });

  it('odrzuca niekompletną kopię i kopię z oczekującym zapisem', async () => {
    load.mockResolvedValueOnce({ ...legacy, readAt: undefined });
    await expect(readCloudImport()).rejects.toThrow('nie ma pełnej kopii');
    load.mockResolvedValue({ ...legacy, pending: [{ role: 'diary', operations: [], id: 'queued', createdAt: stamp }] });
    await expect(readCloudImport()).rejects.toThrow('czekają zapisy');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadToGoogleDrive } from '../../supabase/functions/_shared/googleDriveUpload';

afterEach(() => vi.unstubAllGlobals());

describe('Google Drive upload recovery', () => {
  it('reuses the reserved id and accepts a confirmed conflict without creating another file', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'reserved-id', webViewLink: 'https://drive.google.com/file/d/reserved-id/view' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await uploadToGoogleDrive('token', 'reserved-id', 'teste.pdf', new Uint8Array([1, 2]).buffer, 'application/pdf', 'folder');

    expect(result.fileId).toBe('reserved-id');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new TextDecoder().decode(fetchMock.mock.calls[0][1].body)).toContain('"id":"reserved-id"');
    expect(fetchMock.mock.calls[1][0]).toContain('/files/reserved-id?');
  });

  it('does not report success if the existing file cannot be confirmed', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 409 }))
      .mockResolvedValueOnce(new Response('{}', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(uploadToGoogleDrive('token', 'reserved-id', 'teste.pdf', new ArrayBuffer(0), 'application/pdf'))
      .rejects.toThrow('Não foi possível confirmar');
  });
});

/** Invoke the internal processor with the server's service credential explicitly. */
export async function invokeProcessMedia(
  url: string,
  serviceKey: string,
  mediaFileId: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  return await fetcher(`${url}/functions/v1/process-media`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ mediaFileId }),
  })
}

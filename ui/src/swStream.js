export async function streamWithRetry({ request }) {
  const response = await fetch(request)
  if (response.status !== 429) return response
  const seconds = Number(response.headers.get('Retry-After'))
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 15) return response
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
  request.signal.throwIfAborted()
  return fetch(request)
}

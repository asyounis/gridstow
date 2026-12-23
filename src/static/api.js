// Keep validation messages from the generator, and avoid showing proxy HTML.
export async function checkResponse(response) {
  if (response.ok) return;
  if (response.status === 413) throw Error("Upload too large. Try a smaller photo or design.");
  if (response.status === 429) throw Error("Too many requests. Wait a few seconds and try again.");
  if (response.status === 503) throw Error("The server is busy. Please try again shortly.");
  if (response.status === 504) throw Error("Request timed out. Try a smaller design or photo.");
  if (response.status === 400 && response.headers.get("Content-Type")?.startsWith("text/plain"))
    throw Error(await response.text());
  throw Error("Unable to process this request. Please try again.");
}

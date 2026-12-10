const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

/** Long enough that share ids cannot be guessed: 62¹² is about 3 × 10²¹. */
export const SHORT_ID_LENGTH = 12

export const SHORT_ID_PATTERN = /^[A-Za-z0-9]{12}$/

/** A random id for a share link, from the browser's cryptographic random source. */
export function shortId(
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (bytes) => crypto.getRandomValues(bytes),
): string {
  let id = ''
  // Bytes of 248 or more are skipped, so every letter is equally likely (248 = 4 × 62).
  while (id.length < SHORT_ID_LENGTH) {
    for (const byte of random(new Uint8Array(SHORT_ID_LENGTH * 2))) {
      if (byte < 248 && id.length < SHORT_ID_LENGTH) id += ALPHABET[byte % 62]
    }
  }
  return id
}

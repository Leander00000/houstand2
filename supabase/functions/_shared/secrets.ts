const algorithm = "PBKDF2";
const iterations = 210_000;

function decodeBase64(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function encodeBase64(value: Uint8Array) {
  return btoa(String.fromCharCode(...value));
}

function equalBytes(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

async function derive(secret: string, salt: Uint8Array, roundCount: number) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    algorithm,
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: algorithm, hash: "SHA-256", salt, iterations: roundCount },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function verifySecret(secret: string, encoded: string) {
  const [name, roundText, saltText, hashText] = encoded.split("$");
  const roundCount = Number(roundText);
  if (
    name !== "pbkdf2-sha256" ||
    !Number.isSafeInteger(roundCount) ||
    roundCount < 100_000 ||
    !saltText ||
    !hashText
  ) {
    return false;
  }

  try {
    const expected = decodeBase64(hashText);
    const actual = await derive(secret, decodeBase64(saltText), roundCount);
    return equalBytes(actual, expected);
  } catch {
    return false;
  }
}

export async function hashSecret(secret: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(secret, salt, iterations);
  return `pbkdf2-sha256$${iterations}$${encodeBase64(salt)}$${encodeBase64(hash)}`;
}

export function normalizeSecret(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function validNewSecret(value: string) {
  return value.length >= 4 && value.length <= 64;
}

import type { FileReference } from "./artifacts";

/** Keep public output names readable, portable and inside the SQL allowlist. */
export function validatePackageFilename(name: string, extension: string): void {
  if (name.length > 160 || name.trim() !== name || !/^[A-Za-z0-9][A-Za-z0-9._ -]*$/.test(name) ||
      name.includes("..") || !name.endsWith(`.${extension}`) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name)) {
    throw new Error(`Use a safe filename ending in .${extension} (letters, numbers, spaces, dots, hyphens or underscores; maximum 160 characters).`);
  }
}

export function suggestPackageFilenames(inputs: readonly { filename: string; extension: string; unchanged: boolean }[]): string[] {
  const used = new Set<string>();
  return inputs.map(({ filename, extension, unchanged }) => {
    const stem = filename.replace(/\.[^.]+$/, "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9._ -]/g, "_").replace(/\.{2,}/g, "_").replace(/^[^A-Za-z0-9]+/, "").replace(/[. ]+$/, "") || "dataset";
    const suffix = unchanged ? "_unchanged" : "_blinded";
    const base = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(stem) ? `dataset_${stem}` : stem;
    let index = 1;
    let name: string;
    do {
      const tail = `${suffix}${index === 1 ? "" : `_${index}`}.${extension}`;
      name = `${base.slice(0, 160 - tail.length)}${tail}`;
      index++;
    } while (used.has(name.toLowerCase()));
    validatePackageFilename(name, extension);
    used.add(name.toLowerCase());
    return name;
  });
}

/** Only a standard browser duplicate suffix is tolerated locally. The
 * canonical manifest name and exact byte identity remain authoritative. */
export function matchPackageFile<T extends FileReference>(expected: readonly T[], localName: string, sha256: string, byteLength: number): T {
  const exact = expected.filter(file => file.filename === localName);
  const canonical = localName.replace(/ \([1-9][0-9]*\)(\.[^.]+)$/, "$1");
  const candidates = exact.length ? exact : expected.filter(file => file.filename === canonical);
  const matches = candidates.filter(file => file.sha256 === sha256 && file.byteLength === byteLength);
  if (matches.length !== 1) throw new Error("File integrity verification failed: filename, hash and size must match a registered blinded dataset. Select the file generated for this package.");
  return matches[0];
}

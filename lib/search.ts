/** Without accents or capitals. */
export const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Tells whether a text has every word of a search. "16gb" also finds "16 GB". */
export function searchFor(query: string) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return (text: string) => {
    const spaced = plain(text), joined = spaced.replace(/\s+/g, "");
    return words.every((word) => spaced.includes(word) || joined.includes(word));
  };
}

/** The entries with every word. When some have the words side by side, only those: "zen 5" is not a Zen 3 called 5800X3D. */
export function search<Entry>(entries: Entry[], query: string, textOf: (entry: Entry) => string) {
  const phrase = ` ${plain(query).trim().replace(/\s+/g, " ")}`;
  const found = entries.filter((entry) => searchFor(query)(textOf(entry)));
  const exact = found.filter((entry) => ` ${plain(textOf(entry)).replace(/\s+/g, " ")}`.includes(phrase));
  return exact.length > 0 ? exact : found;
}

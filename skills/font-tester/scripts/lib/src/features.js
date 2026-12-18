import {registeredTags} from "./feature-labels.js";
export function catalogEntries({ entries, incomplete }) {
  const byTag = new Map(entries.map(entry => [entry.tag, entry]));
  return registeredTags.map(tag => {
    const tables = byTag.get(tag)?.tables;
    return { tag, tables: tables || [], presence: tables ? "present" : incomplete ? "unknown" : "absent" };
  });
}


// Bundled by comark-diff's `::pull` and comark-files, which both list files as a tree of folders.

export type PathTree<T> = { name: string; folders: PathTree<T>[]; files: T[] };

/**
 * The items as a tree of folders by their `/` paths, a folder with nothing but one folder in it joined to it, as
 * `a/b`. The root has no name, and every level keeps the order the items came in.
 */
export function pathTree<T>(items: T[], pathOf: (item: T) => string): PathTree<T> {
  const root: PathTree<T> = { name: "", folders: [], files: [] };
  for (const item of items) {
    let folder = root;
    for (const part of pathOf(item).split("/").slice(0, -1)) {
      let next = folder.folders.find((each) => each.name === part);
      if (!next) folder.folders.push((next = { name: part, folders: [], files: [] }));
      folder = next;
    }
    folder.files.push(item);
  }
  const join = (folder: PathTree<T>): PathTree<T> => {
    let current = folder;
    while (current.files.length === 0 && current.folders.length === 1) {
      const only = current.folders[0]!;
      current = { ...only, name: `${current.name}/${only.name}` };
    }
    return { ...current, folders: current.folders.map(join) };
  };
  return { ...root, folders: root.folders.map(join) };
}

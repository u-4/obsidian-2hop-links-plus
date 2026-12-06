export function filePathToLinkText(path: string): string {
  const slash = path.lastIndexOf("/");
  const name = slash >= 0 ? path.slice(slash + 1) : path;
  return name.endsWith(".md") ? name.slice(0, -3) : name;
}

// Remove block reference. e.g. `[[somefile#^7e8e5f]]`
export function removeBlockReference(src: string): string {
  const hash = src.indexOf("#");
  return hash >= 0 ? src.slice(0, hash) : src;
}

export function shouldExcludePath(
  path: string,
  excludePaths: string[]
): boolean {
  return excludePaths.some((excludePath: string) => {
    if (excludePath.endsWith("/")) {
      return path.startsWith(excludePath);
    } else {
      return path === excludePath;
    }
  });
}

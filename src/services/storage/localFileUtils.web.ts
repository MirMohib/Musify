export function checkLocalFileExists(uri: string): boolean {
  return Boolean(uri);
}

export function persistPickedAvatarFile(assetUri: string, _ext: string): string {
  return assetUri;
}

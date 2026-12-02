import { Directory, File, Paths } from 'expo-file-system';

const AVATAR_DIR_NAME = 'profile_avatar';

export function checkLocalFileExists(uri: string): boolean {
  try {
    const file = new File(uri);
    return file.exists;
  } catch {
    return true;
  }
}

export function persistPickedAvatarFile(assetUri: string, ext: string): string {
  try {
    const dir = new Directory(Paths.document, AVATAR_DIR_NAME);
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const dest = new File(dir, `avatar_${Date.now()}${ext}`);
    const src = new File(assetUri);
    src.copy(dest);
    return dest.exists ? dest.uri : assetUri;
  } catch {
    return assetUri;
  }
}

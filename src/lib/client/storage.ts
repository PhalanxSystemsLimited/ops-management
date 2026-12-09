import type { Attachment } from '../types';
import { getBrowserSupabase } from '../supabase/browser';

export const BUCKET = 'task-attachments';
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

function safeName(name: string) {
  return name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-120) || 'file';
}

/** Upload files into `<taskId>/…` (allowed by storage RLS when the task is visible). */
export async function uploadTaskFiles(taskId: string, files: File[]): Promise<Attachment[]> {
  const supabase = getBrowserSupabase();
  const out: Attachment[] = [];
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is larger than 25 MB`);
    const path = `${taskId}/${crypto.randomUUID().slice(0, 8)}-${safeName(file.name)}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
    if (error) throw new Error(`Upload failed for ${file.name}: ${error.message}`);
    out.push({ kind: 'file', name: file.name, path });
  }
  return out;
}

/** Resolve an attachment to a clickable URL (signed for private files). */
export async function resolveAttachmentUrl(attachment: Attachment): Promise<string | null> {
  if (attachment.kind === 'link') return attachment.url ?? null;
  if (!attachment.path) return null;
  const { data, error } = await getBrowserSupabase().storage.from(BUCKET).createSignedUrl(attachment.path, 60 * 10);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export const AVATAR_BUCKET = 'avatars';

/** Upload a compressed avatar into `<userId>/…` (storage RLS only allows your own folder). */
export async function uploadAvatar(userId: string, blob: Blob, type: 'image/webp' | 'image/jpeg'): Promise<string> {
  const supabase = getBrowserSupabase();
  const path = `${userId}/${Date.now()}-${crypto.randomUUID().slice(0, 6)}.${type === 'image/webp' ? 'webp' : 'jpg'}`;
  const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, {
    contentType: type,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) {
    if (/bucket not found/i.test(error.message)) {
      throw new Error('Profile photos are not set up yet. Run the latest database migration in Supabase.');
    }
    throw new Error(`Upload failed: ${error.message}`);
  }
  return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
}

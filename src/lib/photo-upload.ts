import { supabase } from "@/integrations/supabase/client";

const maxSide = 2000;
export const acceptedPhotoTypes = ["image/jpeg", "image/png", "image/webp"];

// Phone photos are often 4000px+ and several MB. Shrinking to 2000px keeps label text readable
// and makes uploads and photo reading faster.
async function shrink(file: File): Promise<Blob> {
  if (!("createImageBitmap" in window)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.type === "image/jpeg" && file.size < 3 * 1024 * 1024) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve) => canvas.toBlob(blob => resolve(blob ?? file), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}

// Saves a photo to the private bucket under <restaurant>/<user>/, the only folder staff may write to.
export async function uploadPhoto(restaurantId: string, file: File) {
  if (!acceptedPhotoTypes.includes(file.type) && !/\.(heic|heif)$/i.test(file.name)) throw new Error("Use a JPEG, PNG or WebP photo.");
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Your session expired. Sign in again.");
  const blob = await shrink(file);
  if (!acceptedPhotoTypes.includes(blob.type)) throw new Error("This photo format isn’t supported. Take the photo again, or use JPEG.");
  if (blob.size > 10 * 1024 * 1024) throw new Error("Use a photo under 10 MB.");
  const extension = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${restaurantId}/${data.user.id}/${crypto.randomUUID()}.${extension}`;
  const saved = await supabase.storage.from("label-photos").upload(path, blob, { contentType: blob.type, upsert: false });
  if (saved.error) throw new Error("The photo couldn’t be saved. Nothing was read or published. Try again.");
  const signed = await supabase.storage.from("label-photos").createSignedUrl(path, 600);
  return { path, previewUrl: signed.data?.signedUrl ?? null };
}

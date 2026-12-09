import { NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { randomUUID } from "crypto";
import { checkAdminAuth } from "@/lib/adminAuth";


// Use Node.js runtime to access Buffer/crypto
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    if (!(await checkAdminAuth())) return NextResponse.json({ error: "Chưa đăng nhập admin." }, { status: 401 });
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (!file.size || file.size > 10 * 1024 * 1024 || !file.type.startsWith("image/") || file.type === "image/svg+xml") {
      return NextResponse.json({ error: "Hãy chọn ảnh hợp lệ, tối đa 10 MB." }, { status: 400 });
    }

    const mimeType = file.type;
    const extension = file.name.match(/\.([a-z0-9]{1,10})$/i)?.[1] ?? mimeType.split("/")[1];
    const fileExt = /^[a-z0-9]{1,10}$/i.test(extension) ? extension.toLowerCase() : "img";
    const fileName = file.name || `upload_${randomUUID()}.${fileExt}`;

    try {
      const form = new FormData();
      form.append("files[]", file, fileName);
      const response = await fetch("https://pone.rs/upload", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(4000),
      });
      if (response.ok) {
        const result = await response.json();
        const link = result?.files?.[0]?.url;
        if (result?.success && typeof link === "string") {
          const url = new URL(link.trim());
          if (url.protocol === "https:" && !url.username && !url.password &&
            (url.hostname === "pone.rs" || url.hostname.endsWith(".pone.rs"))) {
            return NextResponse.json({ url: url.href });
          }
        }
      }
      console.warn("[PONE-ADMIN-UPLOAD] No usable URL, switching to Supabase Storage:", response.status);
    } catch (error) {
      console.warn("[PONE-ADMIN-UPLOAD] Switching to Supabase Storage:", error);
    }

    const supabase = createSupabaseAdmin();
    const storageFileName = `${randomUUID()}.${fileExt}`;
    const bytes = new Uint8Array(await file.arrayBuffer());

    const { error } = await supabase.storage
      .from("question-images")
      .upload(storageFileName, bytes, {
        contentType: mimeType,
      });

    if (error) {
      console.error("[SUPABASE-STORAGE-ERROR]", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const { data: publicUrlData } = supabase.storage
      .from("question-images")
      .getPublicUrl(storageFileName);

    console.log("[STORAGE-FALLBACK-SUCCESS] Supabase URL:", publicUrlData.publicUrl);
    return NextResponse.json({ url: publicUrlData.publicUrl });
  } catch (err) {
    console.error("Upload error", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}

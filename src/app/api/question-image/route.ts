// Relay only public raster images from the question upload host.
export async function GET(request: Request) {
  const file = new URL(request.url).searchParams.get("file");
  if (!file || !/^[a-z0-9_-]{1,128}\.(png|jpe?g|webp|gif|avif)$/i.test(file)) {
    return new Response(null, { status: 400 });
  }
  try {
    const upstream = await fetch("https://u.pone.rs/" + file, {
      redirect: "error", signal: AbortSignal.timeout(8000),
    });
    const type = upstream.headers.get("content-type")?.split(";")[0];
    if (!upstream.ok || !type || !/^image\/(png|jpeg|webp|gif|avif)$/i.test(type)
        || Number(upstream.headers.get("content-length")) > 10 * 1024 * 1024) {
      await upstream.body?.cancel();
      return new Response(null, { status: 502 });
    }
    return new Response(upstream.body, { headers: {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
    } });
  } catch {
    return new Response(null, { status: 502 });
  }
}

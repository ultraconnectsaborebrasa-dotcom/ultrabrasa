import { createFileRoute } from "@tanstack/react-router";

// Serve somente fotos de produtos publicados no cardápio (bucket privado), por nome validado; nada além disso é exposto.
export const Route = createFileRoute("/api/public/catalog-photo/$name")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!/^[A-Za-z0-9._-]{1,120}$/.test(params.name)) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        // Somente fotos vinculadas a um produto publicado no cardápio; rascunhos ficam restritos ao administrador.
        const published = await supabaseAdmin.from("catalog_products").select("product_id").eq("image_url", `/api/public/catalog-photo/${params.name}`).eq("published", true).limit(1);
        if (published.error || !published.data?.length) return new Response("Not found", { status: 404 });
        const { data, error } = await supabaseAdmin.storage.from("catalog-photos").download(params.name);
        if (error || !data) return new Response("Not found", { status: 404 });
        return new Response(data, { headers: { "Content-Type": data.type || "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" } });
      },
    },
  },
});

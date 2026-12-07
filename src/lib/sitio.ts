// Dirección pública del sitio, para el sitemap, robots.txt y las URL absolutas de los metadatos.
// Cuando el dominio propio esté apuntado a Vercel, definí NEXT_PUBLIC_URL_SITIO (p. ej. https://sitiodelpiloto.com.ar)
// en las variables de entorno del proyecto en Vercel; mientras tanto se usa la dirección de Vercel.
export const URL_SITIO = (process.env.NEXT_PUBLIC_URL_SITIO ?? "https://sitiodelpiloto.vercel.app").replace(/\/$/, "");

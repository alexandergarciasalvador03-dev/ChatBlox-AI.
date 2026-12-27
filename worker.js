// ChatBlox AI 7.0 — Cloudflare Worker backend
// Configure GEMINI_API_KEY as a Worker secret. Never put it in index.html.
const ALLOWED_ORIGIN = "https://alexandergarciasalvador03-dev.github.io";
const MODEL = "gemini-3.8-flash";

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (origin && origin !== ALLOWED_ORIGIN) {
      return Response.json({ error: "Origen no autorizado." }, { status: 403, headers: cors });
    }
    if (new URL(request.url).pathname !== "/api/chat" || request.method !== "POST") {
      return Response.json({ error: "Ruta no encontrada." }, { status: 404, headers: cors });
    }
    if (!env.GEMINI_API_KEY) {
      return Response.json({ error: "Falta configurar el secreto GEMINI_API_KEY en Cloudflare." }, { status: 503, headers: cors });
    }
    try {
      const body = await request.json();
      if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return Response.json({ error: "Envía al menos un mensaje." }, { status: 400, headers: cors });
      }
      const messages = body.messages.slice(-12).map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: String(m.content || "").slice(0, 12000) }]
      }));
      const prompt = {
        system_instruction: { parts: [{ text: "Eres ChatBlox AI 7.0, un asistente en español experto en Roblox Studio, Studio Lite y Lua. Responde de forma útil y clara. Cuando generes código, entrega código Lua completo, correcto y explica dónde colocarlo. Prioriza scripts para experiencias propias y no ayudes a explotar juegos ajenos ni a evadir sus protecciones." }] },
        contents: messages,
        generationConfig: { temperature: 0.7, maxOutputTokens: 6000 }
      };
      const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify(prompt)
      });
      const result = await upstream.json();
      if (!upstream.ok) {
        return Response.json({ error: result.error?.message || "El proveedor de IA rechazó la solicitud." }, { status: 502, headers: cors });
      }
      const text = result.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
      if (!text) return Response.json({ error: "La IA no devolvió texto." }, { status: 502, headers: cors });
      return Response.json({ text }, { headers: { ...cors, "Cache-Control": "no-store" } });
    } catch (error) {
      return Response.json({ error: "No se pudo procesar el mensaje: " + error.message }, { status: 400, headers: cors });
    }
  }
};

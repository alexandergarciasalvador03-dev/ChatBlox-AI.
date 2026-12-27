// ChatBlox AI 7.1 — Cloudflare Worker: consejo ChatGPT + Gemini + ChatBlox
// Configure OPENAI_API_KEY and GEMINI_API_KEY as Worker Secrets. Never commit keys.
const ALLOWED_ORIGIN = "https://alexandergarciasalvador03-dev.github.io";
const GEMINI_MODEL = "gemini-3.8-flash";
const OPENAI_MODEL = "gpt-6.3-astra";

const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};

function json(data, status = 200) {
  return Response.json(data, { status, headers: { ...cors, "Cache-Control": "no-store" } });
}

async function gemini(env, prompt, system) {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" + GEMINI_MODEL + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.65, maxOutputTokens: 4500 }
      })
    }
  );
  const data = await response.json();
  if (!response.ok) throw new Error("Gemini: " + (data.error?.message || response.status));
  const answer = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
  if (!answer) throw new Error("Gemini no devolvió texto.");
  return answer;
}

async function chatgpt(env, prompt) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + env.OPENAI_API_KEY
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      instructions: "Eres ChatGPT, miembro de un consejo de asistentes. Ayuda en español, especialmente con Roblox Studio, Studio Lite y Lua. Da soluciones prácticas y seguras para juegos propios. Si generas código, explica dónde colocarlo.",
      input: prompt,
      max_output_tokens: 4500
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error("ChatGPT: " + (data.error?.message || response.status));
  let answer = data.output_text;
  if (!answer && Array.isArray(data.output)) {
    answer = data.output.flatMap(item => item.content || [])
      .filter(part => part.type === "output_text")
      .map(part => part.text).join("\n");
  }
  if (!answer) throw new Error("ChatGPT no devolvió texto.");
  return answer.trim();
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origen no autorizado." }, 403);
    const url = new URL(request.url);
    if (url.pathname !== "/api/chat" || request.method !== "POST") return json({ error: "Ruta no encontrada." }, 404);
    if (!env.GEMINI_API_KEY || !env.OPENAI_API_KEY) {
      return json({ error: "Faltan secretos. Configura GEMINI_API_KEY y OPENAI_API_KEY en Cloudflare Worker → Settings → Variables and Secrets." }, 503);
    }
    try {
      const body = await request.json();
      if (!Array.isArray(body.messages) || !body.messages.length) return json({ error: "Envía al menos un mensaje." }, 400);
      const messages = body.messages.slice(-10).map(m =>
        (m.role === "assistant" ? "Asistente" : "Usuario") + ": " + String(m.content || "").slice(0, 9000)
      ).join("\n\n");
      const prompt = "Conversación reciente:\n" + messages + "\n\nResponde a la última petición del usuario.";
      const [g, o] = await Promise.all([
        gemini(env, prompt, "Eres Gemini, experto en razonamiento y programación Roblox Lua. Analiza el pedido y propone una solución clara en español."),
        chatgpt(env, prompt)
      ]);
      const synthesisPrompt = "Eres ChatBlox AI, coordinador del consejo. Compara las opiniones de ChatGPT y Gemini, resuelve diferencias y escribe una sola respuesta final en español. No inventes que ejecutaste o probaste código. Si incluyes Lua, entrégalo completo y explica su ubicación.\n\nPETICIÓN Y CONTEXTO:\n" + prompt + "\n\nOPINIÓN DE CHATGPT:\n" + o + "\n\nOPINIÓN DE GEMINI:\n" + g + "\n\nRedacta la respuesta conjunta.";
      const finalAnswer = await gemini(env, synthesisPrompt, "Eres ChatBlox AI, el moderador y tercer miembro del consejo. Tu función es sintetizar con criterio las dos opiniones.");
      return json({
        text: finalAnswer,
        council: { chatgpt: "respondió", gemini: "respondió", chatblox: "sintetizó" }
      });
    } catch (error) {
      return json({ error: error.message || "No se pudo procesar la solicitud." }, 502);
    }
  }
};

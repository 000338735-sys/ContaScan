import "dotenv/config";
import express from "express";
import multer from "multer";
import { GoogleGenAI } from "@google/genai";
import path from "node:path";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: "22mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const responseSchema = {
  type: "OBJECT",
  properties: {
    document_type: { type: "STRING" },
    supplier_name: { type: "STRING" },
    supplier_ruc: { type: "STRING" },
    document_number: { type: "STRING" },
    issue_date: { type: "STRING" },
    currency: { type: "STRING" },
    description: { type: "STRING" },
    quantity: { type: "STRING" },
    unit_price: { type: "STRING" },
    subtotal: { type: "STRING" },
    igv: { type: "STRING" },
    total: { type: "STRING" },
    payment_terms: { type: "STRING" },
    due_date: { type: "STRING" },
    full_text: { type: "STRING" },
    image_quality: { type: "STRING" },
    quality_note: { type: "STRING" },
    warnings: { type: "ARRAY", items: { type: "STRING" } },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          description: { type: "STRING" },
          quantity: { type: "STRING" },
          unit_price: { type: "STRING" },
          amount: { type: "STRING" }
        },
        required: ["description", "quantity", "unit_price", "amount"]
      }
    }
  },
  required: [
    "document_type", "supplier_name", "supplier_ruc", "document_number",
    "issue_date", "currency", "description", "quantity", "unit_price",
    "subtotal", "igv", "total", "payment_terms", "due_date", "full_text",
    "image_quality", "quality_note", "warnings", "items"
  ]
};

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, geminiConfigured: Boolean(API_KEY), model: MODEL });
});

app.post("/api/analyze", async (req, res) => {
  try {
    if (!API_KEY) return res.status(503).json({ error: "Falta configurar GEMINI_API_KEY en el servidor. La clave nunca debe colocarse en el navegador." });
    const { mimeType, data, fileName } = req.body || {};
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(mimeType)) return res.status(400).json({ error: "Formato no permitido. Usa JPG, PNG, WEBP o PDF." });
    if (typeof data !== "string" || data.length < 100) return res.status(400).json({ error: "El archivo enviado está vacío o no es válido." });
    if (data.length > 21_000_000) return res.status(413).json({ error: "El documento supera el tamaño máximo permitido de 15 MB." });

    const ai = new GoogleGenAI({ apiKey: API_KEY });
    const prompt = `
Eres un sistema experto en lectura documental y extracción de datos para una empresa peruana.
Analiza visualmente el archivo adjunto. Puede ser factura electrónica, boleta, nota de crédito/débito, orden de compra, cotización, contrato, guía de remisión, recibo u otro documento administrativo.
REGLAS OBLIGATORIAS:
1. Extrae únicamente información que esté realmente visible y legible. Nunca inventes, completes, calcules ni deduzcas campos ausentes.
2. Si un dato no aparece o no puede leerse con seguridad, devuelve exactamente "No identificado".
3. Conserva los importes, decimales, moneda, fechas, códigos y números tal como aparecen; no supongas separadores.
4. En supplier_ruc coloca el RUC solo si es claramente atribuible al proveedor/emisor, no al cliente/receptor.
5. full_text debe transcribir TODO el texto visible, de arriba hacia abajo y respetando saltos de línea, tablas y orden tanto como sea posible. Marca segmentos ilegibles como "[ilegible]" sin adivinarlos.
6. items debe incluir solo líneas de productos/servicios visibles; no inventes cantidades ni precios.
7. image_quality debe ser "Alta", "Media" o "Baja". Advierte si está borrosa, oscura, inclinada, cortada o tiene baja resolución.
8. Devuelve exclusivamente el JSON solicitado.
Nombre del archivo: ${String(fileName || "documento").slice(0, 120)}
`;
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: [{
        role: "user",
        parts: [
          { inlineData: { mimeType, data } },
          { text: prompt }
        ]
      }],
      config: {
        responseMimeType: "application/json",
        responseSchema,
        temperature: 0.1
      }
    });

    let extracted;
    try { extracted = JSON.parse(response.text || "{}"); }
    catch { return res.status(502).json({ error: "Gemini devolvió una respuesta que no pudo interpretarse como JSON. Intenta nuevamente." }); }

    const defaults = ["document_type","supplier_name","supplier_ruc","document_number","issue_date","currency","description","quantity","unit_price","subtotal","igv","total","payment_terms","due_date","full_text","image_quality","quality_note"];
    for (const key of defaults) if (!extracted[key] || !String(extracted[key]).trim()) extracted[key] = "No identificado";
    if (!Array.isArray(extracted.items)) extracted.items = [];
    if (!Array.isArray(extracted.warnings)) extracted.warnings = [];
    res.json({ ok: true, model: MODEL, extracted });
  } catch (error) {
    console.error("Gemini analysis error:", error);
    const message = error?.message || "Error al conectar con Gemini.";
    res.status(500).json({ error: message.includes("API key") ? "Gemini rechazó la API Key. Verifica que sea válida y esté activa." : "No se pudo analizar el documento con Gemini. Revisa la conexión, cuota y configuración del servidor." });
  }
});

app.listen(PORT, () => console.log(`ContaScan disponible en http://localhost:${PORT}`));

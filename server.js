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
    document_series: { type: "STRING" },
    document_number: { type: "STRING" },
    issue_date: { type: "STRING" },
    currency: { type: "STRING" },
    description: { type: "STRING" },
    quantity: { type: "STRING" },
    unit_price: { type: "STRING" },
    subtotal: { type: "STRING" },
    taxable_base: { type: "STRING" },
    exempt_amount: { type: "STRING" },
    unaffected_amount: { type: "STRING" },
    discount: { type: "STRING" },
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
    "document_type", "supplier_name", "supplier_ruc", "document_series", "document_number",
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
Eres un motor profesional de captura documental contable especializado en comprobantes electrónicos del Perú (SUNAT).
Tu tarea es LEER la imagen o PDF visualmente, no completar formularios por intuición. Prioriza precisión sobre cantidad de campos.

TIPOS DE DOCUMENTO: factura electrónica, boleta de venta, recibo por honorarios, nota de crédito, nota de débito, ticket/boleta POS, recibo de servicios u otro documento. Identifica el tipo solo por el texto impreso.

REGLAS CRÍTICAS DE EXTRACCIÓN:
1. Inspecciona toda la página, incluidos encabezado, pie, tablas, sellos, totales y texto pequeño. Lee en el orden visual de arriba hacia abajo.
2. Extrae solo datos visibles. No inventes, no completes dígitos, no deduzcas RUC, fechas, serie, número ni importes. Si no es legible, devuelve "No identificado" y agrega una advertencia.
3. Distingue EMISOR/PROVEEDOR de CLIENTE/ADQUIRENTE. supplier_name y supplier_ruc siempre corresponden al emisor. No uses el RUC del cliente.
4. Separa serie y correlativo. Ejemplo: F001-00004567 => document_series="F001", document_number="00004567". Conserva ceros a la izquierda.
5. Conserva la fecha tal como está impresa (preferentemente DD/MM/AAAA). No cambies día y mes.
6. Identifica moneda por símbolo/código impreso: PEN/S/, USD/US$. No asumas soles por tratarse de Perú.
7. Lee los importes de sus etiquetas exactas: valor de venta/base imponible, operaciones gravadas, exoneradas, inafectas, descuento, IGV, otros cargos e importe total. No confundas subtotal con total.
8. No calcules IGV ni total. No conviertas moneda. No elimines decimales. Si hay varios totales, identifica el total final a pagar; explica ambigüedad en warnings.
9. Extrae cada fila visible de productos/servicios. Respeta descripción, cantidad, precio unitario e importe. No combines filas ni inventes datos faltantes.
10. full_text debe transcribir todo el texto legible. Para zonas dudosas usa [ilegible], nunca adivines.
11. Evalúa calidad: Alta, Media o Baja. Señala desenfoque, reflejos, sombras, perspectiva, recorte, baja resolución, texto diminuto o página incompleta.
12. Revisa coherencia entre importes impresos (base + IGV, descuentos, total), pero NO corrijas ni recalcules. Si parece existir una discrepancia, adviértela.
13. Devuelve exclusivamente el JSON según el esquema. Usa "No identificado" en campos sin evidencia.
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

    const defaults = ["document_type","supplier_name","supplier_ruc","document_series","document_number","issue_date","currency","description","quantity","unit_price","subtotal","taxable_base","exempt_amount","unaffected_amount","discount","igv","total","payment_terms","due_date","full_text","image_quality","quality_note"];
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

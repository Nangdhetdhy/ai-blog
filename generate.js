// api/generate.js — Vercel Serverless Function
// Dipanggil manual ATAU otomatis via cron job harian

const TOPICS = [
  "Tren teknologi AI terbaru",
  "Tips produktivitas kerja dari rumah",
  "Panduan investasi untuk pemula",
  "Gaya hidup sehat dan hemat",
  "Perkembangan dunia bisnis digital",
  "Tips belajar online yang efektif",
  "Inovasi startup Indonesia",
];

export default async function handler(req, res) {
  // Keamanan: hanya izinkan GET (dari cron) atau POST dengan secret key
  if (req.method === "POST") {
    const { secret } = req.body || {};
    if (secret !== process.env.CRON_SECRET) {
      return res.status(401).json({ error: "Unauthorized" });
    }
  }

  try {
    // Pilih topik secara acak atau berurutan berdasarkan hari
    const dayIndex = new Date().getDay();
    const topic = TOPICS[dayIndex % TOPICS.length];

    // 1. Generate artikel dengan Claude AI
    const article = await generateArticle(topic);

    // 2. Simpan ke Supabase
    const saved = await saveToSupabase(article);

    return res.status(200).json({
      success: true,
      message: `Artikel "${article.title}" berhasil dibuat dan disimpan`,
      id: saved.id,
    });
  } catch (error) {
    console.error("Generate error:", error);
    return res.status(500).json({ error: error.message });
  }
}

async function generateArticle(topic) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1500,
      messages: [
        {
          role: "user",
          content: `Tulis artikel blog informatif dalam Bahasa Indonesia tentang: "${topic}"

Ketentuan:
- Panjang sekitar 600-800 kata
- Gaya bahasa santai namun informatif
- Sertakan sub-judul (##)
- Mulai dengan hook menarik
- Akhiri dengan call-to-action

Setelah artikel, tambahkan blok SEO dengan format PERSIS ini:
---SEO---
META_TITLE: [judul SEO maks 60 karakter]
META_DESC: [deskripsi 120-160 karakter]
KEYWORDS: [keyword1, keyword2, keyword3, keyword4, keyword5]
---END SEO---`,
        },
      ],
    }),
  });

  const data = await response.json();
  const fullText = data.content[0].text;

  // Parse konten dan SEO
  let content = fullText;
  let seo = { title: "", desc: "", keywords: [] };

  const seoMatch = fullText.match(/---SEO---([\s\S]*?)---END SEO---/);
  if (seoMatch) {
    content = fullText.replace(/---SEO---[\s\S]*?---END SEO---/, "").trim();
    const block = seoMatch[1];
    const t = block.match(/META_TITLE:\s*(.+)/);
    const d = block.match(/META_DESC:\s*(.+)/);
    const k = block.match(/KEYWORDS:\s*(.+)/);
    if (t) seo.title = t[1].trim();
    if (d) seo.desc = d[1].trim();
    if (k) seo.keywords = k[1].split(",").map((kw) => kw.trim());
  }

  // Ambil judul dari baris pertama H1
  const titleMatch = content.match(/^#\s+(.+)/m);
  const title = titleMatch ? titleMatch[1] : `Artikel: ${topic}`;
  const body = content.replace(/^#\s+.+\n?/m, "").trim();

  return {
    title,
    content: body,
    topic,
    meta_title: seo.title || title,
    meta_desc: seo.desc,
    keywords: seo.keywords,
    status: "published",
    published_at: new Date().toISOString(),
  };
}

async function saveToSupabase(article) {
  const response = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/articles`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: process.env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_ANON_KEY}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify(article),
    }
  );

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Gagal simpan ke Supabase");
  return data[0];
}

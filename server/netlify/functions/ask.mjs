export default async (req) => {
  const body = await req.json();
  const question = body.question;
  const language = String(body.language || body.lang || "en").toLowerCase();
  const isTamil = language.startsWith("ta");
  const key = process.env.GEMINI_API_KEY;

  if (!key) {
    return Response.json({ success: false, error: "API key load aagala" }, { status: 500 });
  }

  const prompt = `You are Bhoomi, a friendly voice farming assistant for Tamil Nadu farmers. Answer in ${isTamil ? "simple spoken Tamil" : "simple English"}. Keep it short, 4 to 5 sentences. Do not use markdown, asterisks, bullet points or symbols, because the answer will be read aloud.\nQuestion: ${question}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    }
  );

  const data = await res.json();
  const answer = data.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!answer) {
    return Response.json(
      { success: false, error: data.error?.message || "No answer" },
      { status: res.status === 200 ? 500 : res.status }
    );
  }

  return Response.json({ success: true, answer });
};
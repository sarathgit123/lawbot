import express from "express";
import bodyParser from "body-parser";
import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

const app = express();
app.use(bodyParser.json());

const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
const SHEET_WEBHOOK_URL = process.env.SHEET_WEBHOOK_URL;

// WHATSAPP VERIFY WEBHOOK
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  res.status(403).send("Forbidden");
});

// RECEIVE WHATSAPP MESSAGE
app.post("/webhook", async (req, res) => {
  try {
    const entry = req.body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!entry) return res.sendStatus(200);

    const from = entry.from;
    const userMsg = entry.text?.body || "";

    // 1️⃣ Send message to DeepSeek for analysis
    const aiResponse = await axios.post(
      "https://api.deepseek.com/chat/completions",
      {
        model: "deepseek-chat",
        messages: [
          {
            role: "system",
            content:
              "You are a legal assistant for Indian laws. Detect category (like family, civil, criminal), emotion, urgency, and ask ONE follow-up question."
          },
          { role: "user", content: userMsg }
        ]
      },
      { headers: { Authorization: `Bearer ${DEEPSEEK_API_KEY}` } }
    );

    const botReply = aiResponse.data.choices[0].message.content;

    // 2️⃣ Save to Google Sheet
    await axios.post(SHEET_WEBHOOK_URL, {
      phone: from,
      message: userMsg
    });

    // 3️⃣ Send WhatsApp Reply
    await axios.post(
      `https://graph.facebook.com/v20.0/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: "whatsapp",
        to: from,
        text: { body: botReply }
      },
      { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` } }
    );

    res.sendStatus(200);
  } catch (err) {
    console.error("Error:", err.response?.data || err);
    res.sendStatus(500);
  }
});

// START SERVER
app.listen(3000, () => console.log("LawBot running on port 3000"));

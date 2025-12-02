import express from "express";
import bodyParser from "body-parser";
import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

const app = express();
app.use(bodyParser.json());

// ENV variables
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
const SHEET_WEBHOOK_URL = process.env.SHEET_WEBHOOK_URL;

// ============================
// VERIFY WEBHOOK (WhatsApp)
// ============================
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// ============================
// RECEIVE WHATSAPP MESSAGE
// ============================
app.post("/webhook", async (req, res) => {
  try {
    const entry = req.body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!entry) return res.sendStatus(200);

    const userNumber = entry.from;
    const userMsg = entry.text?.body || "";

    console.log("Incoming message:", userMsg);

    // ============================
    // CALL DEEPSEEK CHAT MODEL
    // ============================
    const aiRes = await axios.post(
      "https://api.deepseek.com/chat/completions",
      {
        model: "deepseek-chat",
        messages: [
          {
            role: "system",
            content: `
You are "Law Chamber Assistant" — a friendly, polite Indian legal intake chatbot.
Rules:
1. Greet warmly.
2. Ask questions to understand the issue.
3. Identify legal category (family, civil, criminal, property, labour, consumer).
4. Keep message short and simple.
5. Never give final legal opinion.
6. Your job is intake + clarification only.
`
          },
          { role: "user", content: userMsg }
        ]
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
        },
      }
    );

    const botReply =
      aiRes.data?.choices?.[0]?.message?.content ||
      "Could you please explain your issue a bit more?";

    // ============================
    // SAVE TO GOOGLE SHEET
    // ============================
    if (SHEET_WEBHOOK_URL) {
      await axios.post(SHEET_WEBHOOK_URL, {
        phone: userNumber,
        message: userMsg,
        reply: botReply,
        time: new Date().toISOString()
      });
    }

    // ============================
    // SEND REPLY TO WHATSAPP
    // ============================
    await axios.post(
      `https://graph.facebook.com/v20.0/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: "whatsapp",
        to: userNumber,
        text: { body: botReply }
      },
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          "Content-Type": "application/json",
        },
      }
    );

    res.sendStatus(200);
  } catch (error) {
    console.error("Error in Webhook:", error.response?.data || error.message);
    res.sendStatus(500);
  }
});

// ============================
// START SERVER
// ============================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`LawBot running on port ${PORT}`));

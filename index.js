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
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const SHEET_WEBHOOK_URL = process.env.SHEET_WEBHOOK_URL;

// ==================================
// VERIFY WEBHOOK (WhatsApp)
// ==================================
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// ==================================
// RECEIVE WHATSAPP MESSAGE
// ==================================
app.post("/webhook", async (req, res) => {
  try {
    const entry = req.body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!entry) return res.sendStatus(200);

    const userNumber = entry.from;
    const userMsg = entry.text?.body || "";

    console.log("Incoming message:", userMsg);

    // ==================================
    // CALL GPT-4o-mini (FREE ENDPOINT)
    // ==================================
    const aiRes = await axios.post(
      "https://api.openai.com/v1/chat/completions",
      {
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content:
              `You are "Law Chamber Assistant" — a friendly legal intake chatbot for Indian law.
Ask the user polite follow-up questions to understand their issue.`
          },
          { role: "user", content: userMsg }
        ]
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${OPENAI_API_KEY}`,
        },
      }
    );

    const botReply =
      aiRes.data.choices?.[0]?.message?.content ||
      "Could you please explain your issue in a little more detail?";

    // ============================
    // SAVE TO GOOGLE SHEETS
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
    console.error("Error in Webhook:", error.response?.data || error);
    res.sendStatus(500);
  }
});

// START SERVER
app.listen(3000, () => console.log("LawBot running on port 3000"));

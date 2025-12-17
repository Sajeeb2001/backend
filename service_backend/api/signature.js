import formidable from "formidable";
import fs from "fs";
import FormData from "form-data";

// Ensure you set SERVICEM8_API_KEY in your Vercel project/environment variables.
const SERVICEM8_API_KEY = process.env.SERVICEM8_API_KEY;
const SM8_BASE = "https://api.servicem8.com/api_1.0";

export const config = {
  api: {
    bodyParser: false, // Let formidable handle parsing.
  },
};

// Utility to parse multipart/form-data requests (file uploads)
function parseForm(req) {
  return new Promise((resolve, reject) => {
    const form = new formidable.IncomingForm();
    form.parse(req, (err, fields, files) => {
      if (err) reject(err);
      else resolve({ fields, files });
    });
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { fields, files } = await parseForm(req);
    const { jobUUID, note } = fields;
    const file = files.signature;

    if (!jobUUID || !file) {
      return res.status(400).json({ error: "Missing jobUUID or signature" });
    }

    // 1. Send note using new notes API
    const noteResp = await fetch(`${SM8_BASE}/note.json`, {
      method: "POST",
      headers: {
        "X-Api-Key": SERVICEM8_API_KEY,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify({
        related_object: "job",
        note: note || "Customer signature was captured and attached via web portal.",
        uuid: jobUUID,
      }),
    });

    const noteRespText = await noteResp.text();
    if (!noteResp.ok) {
      return res.status(noteResp.status).json({ error: `Note failed: ${noteRespText}` });
    }

    // 2. Upload signature as an attachment
    const fileBuffer = fs.readFileSync(file.filepath);
    const form = new FormData();
    form.append("file", fileBuffer, "signature.png");
    form.append("description", "Customer signature via web");
    form.append("name", "signature.png");

    const attachmentResp = await fetch(
      `${SM8_BASE}/job/${jobUUID}/attachment.json`,
      {
        method: "POST",
        headers: {
          "X-Api-Key": SERVICEM8_API_KEY,
          "Accept": "application/json",
          ...form.getHeaders(),
        },
        body: form,
      }
    );

    const attachRespText = await attachmentResp.text();
    if (!attachmentResp.ok) {
      return res
        .status(attachmentResp.status)
        .json({ error: `Attachment failed: ${attachRespText}` });
    }

    return res.status(200).json({ success: true });

  } catch (err) {
    return res.status(500).json({ error: err.toString() });
  }
}
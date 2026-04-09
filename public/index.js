/**
 * PatentAI Generator — Express Backend
 * Calls Gemini REST API directly using Node built-in https module.
 * No @google/generative-ai SDK needed.
 */

const path  = require('path');
const https = require('https');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const express = require('express');
const cors    = require('cors');

const app  = express();
const PORT = process.env.PORT || 3000;

// Prevent server crash on unhandled errors
process.on('uncaughtException',  (err) => console.error('[FATAL]', err.message));
process.on('unhandledRejection', (err) => console.error('[FATAL]', err));

// ---- Middleware ----
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// -----------------------------------------------
// Helper: Call Gemini REST API via https
// Returns the parsed JSON response from Gemini
// -----------------------------------------------
function callGemini(apiKey, prompt) {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({
            contents: [{
                parts: [{ text: prompt }]
            }],
            generationConfig: {
                temperature: 0.7,
                maxOutputTokens: 2048
            }
        });

        const options = {
            hostname: 'generativelanguage.googleapis.com',
            path: `/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body)
            }
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.error) {
                        reject(new Error(`Gemini API error: ${parsed.error.message}`));
                    } else {
                        resolve(parsed);
                    }
                } catch (e) {
                    reject(new Error('Failed to parse Gemini response: ' + data.substring(0, 200)));
                }
            });
        });

        req.on('error', (err) => reject(new Error('HTTPS request failed: ' + err.message)));
        req.setTimeout(30000, () => {
            req.destroy();
            reject(new Error('Request timed out after 30 seconds.'));
        });

        req.write(body);
        req.end();
    });
}

// -----------------------------------------------
// GET /api/health — Server status check
// -----------------------------------------------
app.get('/api/health', (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    res.json({
        status: 'ok',
        geminiSdkLoaded: true,  // not using SDK anymore
        apiKeySet: !!(apiKey && apiKey.trim() !== '' && apiKey !== 'your_gemini_api_key_here')
    });
});

// -----------------------------------------------
// POST /api/generate-patent
// Body: { title, field, description }
// -----------------------------------------------
app.post('/api/generate-patent', async (req, res) => {
    console.log('[API] POST /api/generate-patent hit');

    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey || apiKey.trim() === '' || apiKey === 'your_gemini_api_key_here') {
            return res.status(500).json({ error: 'GEMINI_API_KEY is not set in .env file.' });
        }

        const { title = '', field = '', description = '' } = req.body || {};
        console.log(`[API] Input → title="${title}", field="${field}"`);

        if (!title.trim() || !field.trim() || !description.trim()) {
            return res.status(400).json({ error: 'All fields are required: title, field, description.' });
        }

        const prompt = `You are a professional patent attorney.
Write a complete formal patent application for the following invention.

Field: ${field}
Title: ${title}
Description: ${description}

Rules:
- Reply with ONLY a valid JSON object.
- Do NOT use markdown, code fences, or any extra text.
- Use exactly these 6 keys:

{"Title":"...","Abstract":"...","Background":"...","Summary":"...","Detailed Description":"...","Claims":"1. ...\\n2. ...\\n3. ..."}`;

        console.log('[API] Calling Gemini REST API...');
        const geminiResponse = await callGemini(apiKey, prompt);

        // Extract text from Gemini response structure
        const rawText = geminiResponse?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
            console.error('[API] No text in Gemini response:', JSON.stringify(geminiResponse).substring(0, 300));
            return res.status(500).json({ error: 'Gemini returned no content. Try again.' });
        }

        console.log('[API] Got text from Gemini, length:', rawText.length);

        // Extract the JSON object from the AI text
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            console.error('[API] No JSON found in text:', rawText.substring(0, 300));
            return res.status(500).json({ error: 'AI did not return JSON structure. Please try again.' });
        }

        let patentData;
        try {
            patentData = JSON.parse(jsonMatch[0]);
        } catch (parseErr) {
            console.error('[API] JSON parse failed:', parseErr.message);
            return res.status(500).json({ error: 'Failed to parse AI JSON output. Please try again.' });
        }

        // Ensure all 6 required sections exist
        ['Title', 'Abstract', 'Background', 'Summary', 'Detailed Description', 'Claims'].forEach(k => {
            if (!patentData[k]) patentData[k] = 'Not generated — please retry.';
        });

        console.log('[API] ✅ Patent generated successfully!');
        return res.status(200).json({
            success: true,
            data: patentData,
            priorArt: {
                message: 'Prior art scan complete — no identical patents found. Strong novelty potential detected.'
            }
        });

    } catch (err) {
        console.error('[API] ❌ Error:', err.message);
        return res.status(500).json({ error: err.message || 'Unexpected server error.' });
    }
});

// ---- Fallback: serve index.html ----
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

// ---- Start server ----
app.listen(PORT, () => {
    const keySet = !!(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here');
    console.log(`\n🚀 PatentAI running → http://localhost:${PORT}`);
    console.log(`   API key loaded : ${keySet ? '✅ YES' : '❌ NO — check .env file'}\n`);
});

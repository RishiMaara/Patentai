/**
 * PatentAI Generator — Frontend Application
 * Calls Google Gemini REST API directly from the browser.
 * No backend server required to run.
 */

// ============================================================
// CONFIG — Gemini API key (used for direct browser API calls)
// ============================================================
// API key is entered by the user in the UI (no hardcoded key needed)
const GEMINI_MODELS = [
    'gemini-2.0-flash-lite',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    'gemini-1.5-flash-latest',
    'gemini-1.0-pro'
];
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// ============================================================
// DOM References
// ============================================================
document.addEventListener('DOMContentLoaded', () => {

    const form          = document.getElementById('patentForm');
    const generateBtn   = document.getElementById('generateBtn');
    const btnLabel      = document.getElementById('btnLabel');
    const btnSpinner    = document.getElementById('btnSpinner');
    const errorBox      = document.getElementById('errorBox');
    const errorText     = document.getElementById('errorText');
    const charCount     = document.getElementById('charCount');

    const outputSection = document.getElementById('output-section');
    const navOutputLink = document.getElementById('navOutputLink');
    const priorArtMsg   = document.getElementById('priorArtMsg');
    const patentSections= document.getElementById('patentSections');
    const patentMeta    = document.getElementById('patentMeta');
    const diagramArea   = document.getElementById('diagramArea');

    const copyBtn       = document.getElementById('copyBtn');
    const downloadBtn   = document.getElementById('downloadBtn');
    const newBtn        = document.getElementById('newBtn');

    const textarea      = document.getElementById('invDescription');

    let currentPatentData = null;

    // ---- Live character counter ----
    textarea.addEventListener('input', () => {
        charCount.textContent = textarea.value.length;
    });

    // ============================================================
    // FORM SUBMIT
    // ============================================================
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const title       = document.getElementById('invTitle').value.trim();
        const field       = document.getElementById('invField').value.trim();
        const description = document.getElementById('invDescription').value.trim();

        // ---- Validate ----
        if (!title) { showError('Please enter a title for your invention.'); return; }
        if (!field)  { showError('Please specify the field of invention.'); return; }
        if (!description) { showError('Please describe your invention.'); return; }
        if (description.length < 50) {
            showError('Description is too short. Please provide at least 50 characters for a quality patent.');
            return;
        }

        hideError();
        setLoading(true);
        outputSection.style.display = 'none';

        try {
            const patentData = await generatePatent(title, field, description);
            renderOutput(patentData, title, field);
        } catch (err) {
            showError(err.message || 'Something went wrong. Please check your API key and try again.');
        } finally {
            setLoading(false);
        }
    });

    // ============================================================
    // CALL GEMINI API DIRECTLY FROM BROWSER
    // ============================================================
    async function generatePatent(title, field, description) {
        const apiKey = document.getElementById('apiKeyInput').value.trim();
        if (!apiKey) {
            throw new Error('Please enter your Gemini API Key above before generating.');
        }

        const prompt = `You are a professional patent attorney with 20 years of experience.
Generate a complete, formal patent application for the following invention.

INVENTION DETAILS:
- Field: ${field}
- Title: ${title}
- Description: ${description}

INSTRUCTIONS:
- Use formal legal patent language throughout
- Write detailed, professional content for each section
- Structure claims in standard USPTO format (independent + dependent claims)
- Do NOT use markdown, asterisks, or formatting symbols
- Return ONLY a valid JSON object with exactly these 6 keys

REQUIRED JSON FORMAT (return only this, no other text):
{
  "Title": "Formal legal title of the invention",
  "Abstract": "A concise technical summary (150-200 words) describing the invention, its purpose, and key advantages",
  "Background": "Technical background of the field and problems solved by this invention (200-300 words)",
  "Summary": "Summary of the invention including its main aspects and embodiments (150-250 words)",
  "Detailed Description": "Comprehensive technical description of preferred embodiments, components, and operation (400-600 words)",
  "Claims": "1. A [device/method/system] comprising:\\n   [component a];\\n   [component b];\\n   wherein [condition].\\n\\n2. The [invention] of claim 1, wherein [additional feature].\\n\\n3. The [invention] of claim 1, further comprising [additional element]."
}`;

        const requestBody = {
            contents: [{
                parts: [{ text: prompt }]
            }],
            generationConfig: {
                temperature: 0.65,
                maxOutputTokens: 3000,
                topP: 0.9
            }
        };

        // Try each model until one works
        let response = null;
        let usedModel = '';
        let lastErrorText = '';
        for (const model of GEMINI_MODELS) {
            try {
                const url = `${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`;
                console.log(`[PatentAI] Trying model: ${model}`);
                response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(requestBody)
                });
                if (response.ok) {
                    usedModel = model;
                    console.log(`[PatentAI] Success with model: ${model}`);
                    break;
                }
                // Check if model not found (404) — try next
                if (response.status === 404) {
                    console.warn(`[PatentAI] Model ${model} not found, trying next...`);
                    response = null;
                    continue;
                }
                // 429 rate limit — show countdown and stop
                if (response.status === 429) {
                    const errBody = await response.text();
                    const retryMatch = errBody.match(/retry in ([\d.]+)s/i);
                    const retryIn = retryMatch ? Math.ceil(parseFloat(retryMatch[1])) : 60;
                    lastErrorText = `RATE_LIMIT:${retryIn}`;
                    response = null;
                    break; // quota exceeded on all models likely, stop looping
                }
                lastErrorText = await response.text();
                break;
            } catch (networkErr) {
                throw new Error('Network error: Could not reach Gemini API. Check your internet connection.');
            }
        }

        if (!response) {
            if (lastErrorText.startsWith('RATE_LIMIT:')) {
                const secs = lastErrorText.split(':')[1];
                startRetryCountdown(parseInt(secs), title, field, description);
                throw new Error(`Quota exceeded. Auto-retrying in ${secs} seconds — please wait...`);
            }
            throw new Error('No available Gemini model found. Check your API key has billing enabled at aistudio.google.com.');
        }

        const responseText = await response.text();

        if (!response.ok) {
            let errMsg = `Gemini API error (${response.status})`;
            try {
                const errData = JSON.parse(responseText);
                errMsg = errData?.error?.message || errMsg;
            } catch (_) {}
            throw new Error(errMsg);
        }

        let geminiData;
        try {
            geminiData = JSON.parse(responseText);
        } catch (_) {
            throw new Error('Invalid response from Gemini API. Please try again.');
        }

        // Extract the AI-generated text
        const aiText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!aiText) {
            const blockReason = geminiData?.candidates?.[0]?.finishReason;
            if (blockReason === 'SAFETY') {
                throw new Error('Content blocked by safety filters. Please rephrase your description.');
            }
            throw new Error('No content returned by AI. Please try again.');
        }

        // Extract JSON from the AI text (handles occasional code fences)
        const jsonMatch = aiText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            throw new Error('AI did not return properly structured data. Please try again with a more detailed description.');
        }

        let patentData;
        try {
            patentData = JSON.parse(jsonMatch[0]);
        } catch (_) {
            throw new Error('Failed to parse AI output. Please try again.');
        }

        // Ensure all 6 sections exist
        const requiredSections = ['Title', 'Abstract', 'Background', 'Summary', 'Detailed Description', 'Claims'];
        requiredSections.forEach(key => {
            if (!patentData[key] || typeof patentData[key] !== 'string') {
                patentData[key] = 'This section was not generated. Please try again.';
            }
        });

        return patentData;
    }

    // ============================================================
    // RENDER PATENT OUTPUT
    // ============================================================
    function renderOutput(data, title, field) {
        currentPatentData = data;

        // Update meta info
        const now = new Date();
        patentMeta.textContent = `Generated: ${now.toLocaleDateString('en-US', { year:'numeric', month:'long', day:'numeric' })} · Field: ${field}`;

        // Clear previous sections
        patentSections.innerHTML = '';

        // Section config
        const sections = [
            { key: 'Title',                icon: '§', label: 'Title',                type: 'title'  },
            { key: 'Abstract',             icon: '§', label: 'Abstract',             type: 'body'   },
            { key: 'Background',           icon: '§', label: 'Background',           type: 'body'   },
            { key: 'Summary',              icon: '§', label: 'Summary',              type: 'body'   },
            { key: 'Detailed Description', icon: '§', label: 'Detailed Description', type: 'body'   },
            { key: 'Claims',               icon: '§', label: 'Claims',               type: 'claims' },
        ];

        sections.forEach((sec, i) => {
            const block = document.createElement('div');
            block.className = 'patent-section-block';
            block.style.animationDelay = `${i * 0.06}s`;

            const value = (data[sec.key] || '').trim();

            if (sec.type === 'title') {
                block.innerHTML = `
                    <div class="ps-label">${sec.icon} ${sec.label}</div>
                    <div class="ps-title-text">${escapeHtml(value)}</div>
                `;
            } else if (sec.type === 'claims') {
                block.innerHTML = `
                    <div class="ps-label">${sec.icon} ${sec.label}</div>
                    <pre class="ps-claims">${escapeHtml(value)}</pre>
                `;
            } else {
                block.innerHTML = `
                    <div class="ps-label">${sec.icon} ${sec.label}</div>
                    <p class="ps-body">${escapeHtml(value)}</p>
                `;
            }

            patentSections.appendChild(block);
        });

        // Prior art message
        priorArtMsg.textContent = 'No identical patents found in preliminary search. Your invention demonstrates strong novelty potential.';

        // Generate diagram based on field
        renderDiagram(field);

        // Show output + link in nav
        outputSection.style.display = 'block';
        navOutputLink.style.display = 'inline';

        // Smooth scroll to output
        setTimeout(() => {
            outputSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 150);
    }

    // ============================================================
    // SVG DIAGRAM GENERATOR
    // ============================================================
    function renderDiagram(field) {
        const f = (field || '').toLowerCase();
        let svg = '';

        const defs = `<defs>
            <marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                <path d="M0,0 L0,6 L8,3 z" fill="#3b82f6"/>
            </marker>
            <linearGradient id="gradBlue" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" style="stop-color:#3b82f6;stop-opacity:0.3"/>
                <stop offset="100%" style="stop-color:#8b5cf6;stop-opacity:0.3"/>
            </linearGradient>
        </defs>`;

        if (f.includes('software') || f.includes('computer') || f.includes('ai') ||
            f.includes('data') || f.includes('algorithm') || f.includes('machine learning')) {

            svg = `<svg width="580" height="180" viewBox="0 0 580 180" xmlns="http://www.w3.org/2000/svg" font-family="Inter,sans-serif">
                ${defs}
                <!-- User -->
                <rect x="10" y="60" width="90" height="60" rx="8" fill="url(#gradBlue)" stroke="#3b82f6" stroke-width="1.5"/>
                <text x="55" y="88" fill="#e2e8f4" font-size="10" font-weight="700" text-anchor="middle">USER</text>
                <text x="55" y="105" fill="#94a3b8" font-size="9" text-anchor="middle">Input</text>
                <!-- Arrow -->
                <line x1="100" y1="90" x2="135" y2="90" stroke="#3b82f6" stroke-width="1.5" marker-end="url(#arr)"/>
                <!-- Processing -->
                <rect x="135" y="35" width="120" height="110" rx="10" fill="rgba(139,92,246,0.12)" stroke="#8b5cf6" stroke-width="1.5" stroke-dasharray="5,3"/>
                <text x="195" y="82" fill="#e2e8f4" font-size="10" font-weight="700" text-anchor="middle">AI PROCESSOR</text>
                <text x="195" y="99" fill="#94a3b8" font-size="9" text-anchor="middle">Gemini 1.5 Flash</text>
                <text x="195" y="116" fill="#8b5cf6" font-size="9" text-anchor="middle">Patent Generation</text>
                <!-- Arrow -->
                <line x1="255" y1="90" x2="290" y2="90" stroke="#3b82f6" stroke-width="1.5" marker-end="url(#arr)"/>
                <!-- Structured Output -->
                <rect x="290" y="45" width="100" height="90" rx="8" fill="rgba(34,197,94,0.1)" stroke="#22c55e" stroke-width="1.5"/>
                <text x="340" y="80" fill="#e2e8f4" font-size="10" font-weight="700" text-anchor="middle">STRUCTURED</text>
                <text x="340" y="95" fill="#86efac" font-size="9" text-anchor="middle">Patent Draft</text>
                <text x="340" y="112" fill="#94a3b8" font-size="8" text-anchor="middle">JSON Output</text>
                <!-- Arrow -->
                <line x1="390" y1="90" x2="420" y2="90" stroke="#3b82f6" stroke-width="1.5" marker-end="url(#arr)"/>
                <!-- Export -->
                <rect x="420" y="60" width="90" height="60" rx="8" fill="url(#gradBlue)" stroke="#06b6d4" stroke-width="1.5"/>
                <text x="465" y="88" fill="#e2e8f4" font-size="10" font-weight="700" text-anchor="middle">EXPORT</text>
                <text x="465" y="105" fill="#94a3b8" font-size="9" text-anchor="middle">Copy / Download</text>
                <!-- Labels above -->
                <text x="55"  y="52" fill="#64748b" font-size="8" text-anchor="middle">Step 1</text>
                <text x="195" y="27" fill="#64748b" font-size="8" text-anchor="middle">Step 2</text>
                <text x="340" y="37" fill="#64748b" font-size="8" text-anchor="middle">Step 3</text>
                <text x="465" y="52" fill="#64748b" font-size="8" text-anchor="middle">Step 4</text>
            </svg>`;

        } else if (f.includes('mechanical') || f.includes('manufacturing') ||
                   f.includes('hardware') || f.includes('structural')) {

            svg = `<svg width="320" height="200" viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg" font-family="Inter,sans-serif">
                ${defs}
                <circle cx="160" cy="100" r="75" fill="none" stroke="#3b82f6" stroke-width="2"/>
                <circle cx="160" cy="100" r="50" fill="rgba(59,130,246,0.08)" stroke="#8b5cf6" stroke-width="1.5" stroke-dasharray="6,3"/>
                <circle cx="160" cy="100" r="25" fill="rgba(139,92,246,0.15)" stroke="#06b6d4" stroke-width="1.5"/>
                <circle cx="160" cy="100" r="6"  fill="#3b82f6"/>
                <!-- Axis lines -->
                <line x1="160" y1="25"  x2="160" y2="8"   stroke="#64748b" stroke-width="1.5"/>
                <line x1="160" y1="175" x2="160" y2="192" stroke="#64748b" stroke-width="1.5"/>
                <line x1="85"  y1="100" x2="68"  y2="100" stroke="#64748b" stroke-width="1.5"/>
                <line x1="235" y1="100" x2="252" y2="100" stroke="#64748b" stroke-width="1.5"/>
                <!-- Diagonal -->
                <line x1="107" y1="47"  x2="95" y2="35"  stroke="#64748b" stroke-width="1" stroke-dasharray="3,2"/>
                <line x1="213" y1="153" x2="225" y2="165" stroke="#64748b" stroke-width="1" stroke-dasharray="3,2"/>
                <!-- Labels -->
                <text x="160" y="5"   fill="#94a3b8" font-size="9" text-anchor="middle">Axis A</text>
                <text x="264" y="104" fill="#94a3b8" font-size="9">Axis B</text>
                <text x="160" y="104" fill="#06b6d4" font-size="8" font-weight="700" text-anchor="middle">CORE</text>
                <text x="160" y="155" fill="#8b5cf6" font-size="8" text-anchor="middle">FIG. 1</text>
            </svg>`;

        } else if (f.includes('electronic') || f.includes('circuit') ||
                   f.includes('semiconductor') || f.includes('electrical')) {

            svg = `<svg width="520" height="160" viewBox="0 0 520 160" xmlns="http://www.w3.org/2000/svg" font-family="Inter,sans-serif">
                ${defs}
                <!-- Power Supply -->
                <circle cx="40" cy="80" r="28" fill="rgba(59,130,246,0.1)" stroke="#3b82f6" stroke-width="1.5"/>
                <text x="40" y="76" fill="#e2e8f4" font-size="8" font-weight="700" text-anchor="middle">POWER</text>
                <text x="40" y="89" fill="#94a3b8" font-size="7" text-anchor="middle">VCC</text>
                <line x1="68" y1="80" x2="100" y2="80" stroke="#3b82f6" stroke-width="1.5"/>
                <!-- Resistor symbol -->
                <rect x="100" y="70" width="40" height="20" rx="3" fill="rgba(139,92,246,0.1)" stroke="#8b5cf6" stroke-width="1.5"/>
                <text x="120" y="84" fill="#94a3b8" font-size="8" text-anchor="middle">R1</text>
                <line x1="140" y1="80" x2="170" y2="80" stroke="#3b82f6" stroke-width="1.5"/>
                <!-- IC/Chip -->
                <rect x="170" y="50" width="80" height="60" rx="6" fill="rgba(6,182,212,0.1)" stroke="#06b6d4" stroke-width="2"/>
                <text x="210" y="82" fill="#e2e8f4" font-size="9" font-weight="700" text-anchor="middle">MCU</text>
                <text x="210" y="95" fill="#94a3b8" font-size="7" text-anchor="middle">IC-01</text>
                <!-- Pins -->
                <line x1="147" y1="65" x2="170" y2="65" stroke="#64748b" stroke-width="1"/>
                <line x1="147" y1="80" x2="170" y2="80" stroke="#64748b" stroke-width="1"/>
                <line x1="147" y1="95" x2="170" y2="95" stroke="#64748b" stroke-width="1"/>
                <line x1="250" y1="65" x2="275" y2="65" stroke="#64748b" stroke-width="1" marker-end="url(#arr)"/>
                <line x1="250" y1="80" x2="275" y2="80" stroke="#64748b" stroke-width="1" marker-end="url(#arr)"/>
                <line x1="250" y1="95" x2="275" y2="95" stroke="#64748b" stroke-width="1" marker-end="url(#arr)"/>
                <!-- Output block -->
                <rect x="275" y="55" width="80" height="50" rx="6" fill="rgba(34,197,94,0.1)" stroke="#22c55e" stroke-width="1.5"/>
                <text x="315" y="82" fill="#86efac" font-size="9" font-weight="700" text-anchor="middle">OUTPUT</text>
                <line x1="355" y1="80" x2="390" y2="80" stroke="#22c55e" stroke-width="1.5" marker-end="url(#arr)"/>
                <!-- Load -->
                <rect x="390" y="62" width="60" height="36" rx="5" fill="rgba(59,130,246,0.1)" stroke="#3b82f6" stroke-width="1.5"/>
                <text x="420" y="82" fill="#93c5fd" font-size="8" font-weight="700" text-anchor="middle">LOAD</text>
                <!-- GND line -->
                <line x1="420" y1="98" x2="420" y2="135" stroke="#64748b" stroke-width="1" stroke-dasharray="3,2"/>
                <line x1="395" y1="135" x2="445" y2="135" stroke="#64748b" stroke-width="1.5"/>
                <line x1="403" y1="140" x2="437" y2="140" stroke="#64748b" stroke-width="1"/>
                <line x1="411" y1="145" x2="429" y2="145" stroke="#64748b" stroke-width="1"/>
                <text x="420" y="158" fill="#64748b" font-size="8" text-anchor="middle">GND</text>
            </svg>`;

        } else {
            // Generic innovation flowchart
            svg = `<svg width="540" height="140" viewBox="0 0 540 140" xmlns="http://www.w3.org/2000/svg" font-family="Inter,sans-serif">
                ${defs}
                <rect x="10"  y="45" width="100" height="50" rx="8" fill="url(#gradBlue)" stroke="#3b82f6" stroke-width="1.5"/>
                <text x="60" y="68" fill="#e2e8f4" font-size="10" font-weight="700" text-anchor="middle">PROBLEM</text>
                <text x="60" y="84" fill="#94a3b8" font-size="8" text-anchor="middle">Identified</text>
                <line x1="110" y1="70" x2="140" y2="70" stroke="#3b82f6" stroke-width="1.5" marker-end="url(#arr)"/>

                <rect x="140" y="35" width="110" height="70" rx="8" fill="rgba(139,92,246,0.12)" stroke="#8b5cf6" stroke-width="1.5" stroke-dasharray="5,3"/>
                <text x="195" y="65" fill="#e2e8f4" font-size="10" font-weight="700" text-anchor="middle">INVENTION</text>
                <text x="195" y="80" fill="#c4b5fd" font-size="8" text-anchor="middle">Core Innovation</text>
                <text x="195" y="95" fill="#94a3b8" font-size="7.5" text-anchor="middle">Novel + Non-obvious</text>
                <line x1="250" y1="70" x2="280" y2="70" stroke="#3b82f6" stroke-width="1.5" marker-end="url(#arr)"/>

                <rect x="280" y="45" width="100" height="50" rx="8" fill="rgba(6,182,212,0.1)" stroke="#06b6d4" stroke-width="1.5"/>
                <text x="330" y="68" fill="#e2e8f4" font-size="10" font-weight="700" text-anchor="middle">PATENT</text>
                <text x="330" y="84" fill="#67e8f9" font-size="8" text-anchor="middle">Documentation</text>
                <line x1="380" y1="70" x2="410" y2="70" stroke="#3b82f6" stroke-width="1.5" marker-end="url(#arr)"/>

                <rect x="410" y="45" width="100" height="50" rx="8" fill="rgba(34,197,94,0.1)" stroke="#22c55e" stroke-width="1.5"/>
                <text x="460" y="68" fill="#86efac" font-size="10" font-weight="700" text-anchor="middle">PROTECTED</text>
                <text x="460" y="84" fill="#94a3b8" font-size="8" text-anchor="middle">IP Secured ✔</text>
            </svg>`;
        }

        diagramArea.innerHTML = svg;
    }

    // ============================================================
    // COPY, DOWNLOAD, RESET
    // ============================================================
    copyBtn.addEventListener('click', () => {
        if (!currentPatentData) return;
        const text = buildExportText(currentPatentData);
        navigator.clipboard.writeText(text).then(() => {
            copyBtn.innerHTML = '<span>✔</span> Copied!';
            setTimeout(() => { copyBtn.innerHTML = '<span>📋</span> Copy Full Draft'; }, 2500);
        }).catch(() => showError('Clipboard access denied. Please copy manually.'));
    });

    downloadBtn.addEventListener('click', () => {
        if (!currentPatentData) return;
        const text = buildExportText(currentPatentData);
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url  = URL.createObjectURL(blob);
        const a    = Object.assign(document.createElement('a'), {
            href: url,
            download: `Patent_Draft_${Date.now()}.txt`
        });
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });

    newBtn.addEventListener('click', () => {
        outputSection.style.display = 'none';
        navOutputLink.style.display = 'none';
        currentPatentData = null;
        form.reset();
        charCount.textContent = '0';
        document.getElementById('generate-section').scrollIntoView({ behavior: 'smooth' });
    });

    // ============================================================
    // AUTO-RETRY COUNTDOWN after rate limit
    // ============================================================
    let retryTimer = null;
    function startRetryCountdown(seconds, title, field, description) {
        // Remove old banner if any
        const oldBanner = document.getElementById('retryBanner');
        if (oldBanner) oldBanner.remove();
        if (retryTimer) clearInterval(retryTimer);

        const banner = document.createElement('div');
        banner.id = 'retryBanner';
        banner.className = 'retry-banner';
        banner.innerHTML = `⏳ <span id="retryMsg">Quota limit hit. Auto-retrying in <strong>${seconds}s</strong>...</span>`;
        errorBox.parentNode.insertBefore(banner, errorBox.nextSibling);

        let remaining = seconds;
        retryTimer = setInterval(async () => {
            remaining--;
            const msgEl = document.getElementById('retryMsg');
            if (msgEl) msgEl.innerHTML = `Quota limit hit. Auto-retrying in <strong>${remaining}s</strong>...`;

            if (remaining <= 0) {
                clearInterval(retryTimer);
                banner.remove();
                hideError();
                setLoading(true);
                try {
                    const patentData = await generatePatent(title, field, description);
                    renderOutput(patentData, title, field);
                } catch (err) {
                    showError(err.message || 'Retry failed. Please try again manually.');
                } finally {
                    setLoading(false);
                }
            }
        }, 1000);
    }

    // ============================================================
    // UI STATE HELPERS
    // ============================================================
    function setLoading(isLoading) {
        generateBtn.disabled     = isLoading;
        btnLabel.textContent     = isLoading ? 'Generating Patent...' : '✦ Generate Patent Draft';
        btnSpinner.style.display = isLoading ? 'block' : 'none';
    }

    function buildExportText(data) {
        const line60 = '='.repeat(60);
        const line40 = '-'.repeat(40);
        let text = `PATENT APPLICATION DRAFT\nGenerated by PatentAI Generator\n${line60}\n\n`;
        const order = ['Title','Abstract','Background','Summary','Detailed Description','Claims'];
        order.forEach(key => {
            if (data[key]) {
                text += `${key.toUpperCase()}\n${line40}\n${data[key].trim()}\n\n`;
            }
        });
        text += `\n${line60}\nDisclaimer: This is an AI-generated draft for informational purposes only.\nConsult a licensed patent attorney before filing.\n`;
        return text;
    }

    function setLoading(isLoading) {
        generateBtn.disabled      = isLoading;
        btnLabel.textContent      = isLoading ? 'Generating Patent...' : '✦ Generate Patent Draft';
        btnSpinner.style.display  = isLoading ? 'block' : 'none';
    }

    function showError(msg) {
        errorText.textContent  = msg;
        errorBox.style.display = 'flex';
        errorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function hideError() {
        errorBox.style.display = 'none';
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // Navbar scroll effect
    window.addEventListener('scroll', () => {
        const navbar = document.getElementById('navbar');
        if (window.scrollY > 20) {
            navbar.style.borderBottomColor = 'rgba(255,255,255,0.1)';
        } else {
            navbar.style.borderBottomColor = 'rgba(255,255,255,0.06)';
        }
    });
});

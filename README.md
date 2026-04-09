# PatentAI Generator

PatentAI Generator is a full-stack web application designed for intelligent patent drafting. It takes a technical innovation description, contacts an AI API (Google Gemini), and generates a professional, structured patent draft including the title, abstract, background, summary, detailed description, and claims.

## Features

- **Modern UI**: Clean, engaging interface, responsive design, dark mode aesthetics with neon highlights.
- **AI Patent Generation**: Automates the initial drafting of a professional patent application.
- **REST API Backend**: Fast and robust Node.js with Express backend that interfaces directly with the AI service.
- **Mock Diagrams**: Generates dynamic diagrams based on the field of invention.
- **Copy & Download**: Export generated patents effortlessly.

## Architecture & Tech Stack

- **Frontend**: HTML5, CSS3 (Custom Variables, Flexbox, Gradients), Vanilla JavaScript.
- **Backend**: Node.js & Express.js server providing a REST API endpoint and statically serving the frontend.
- **AI Provider**: Google Gemini API via `@google/generative-ai` SDK (designed to easily substitute with OpenAI if preferred).

## Prerequisites

- [Node.js](https://nodejs.org/en/) installed on your machine.
- A free Google Gemini API Key (get one from [Google AI Studio](https://aistudio.google.com/)).

## Setup Instructions

1. **Configure Environment Variables**
   Rename `.env.example` to `.env`:
   \`\`\`bash
   cp .env.example .env
   \`\`\`
   Open `.env` and set your \`GEMINI_API_KEY\`.

2. **Install Dependencies**
   From the root of the project, install the necessary backend dependencies:
   \`\`\`bash
   npm install
   \`\`\`

3. **Run the Application**
   Start the Node server:
   \`\`\`bash
   npm start
   \`\`\`

4. **Access the Website**
   Open your browser and navigate to the address logged in the console, e.g.:
   \`\`\`
   http://localhost:3000
   \`\`\`

## Usage
- Enter an invention title, technical field, and detailed description on the homepage form.
- Click "Generate Patent Draft".
- Wait for the server to process the request using the AI API.
- Read through the generated sections and copy/download the text securely!
